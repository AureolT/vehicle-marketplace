import type { Page } from '@playwright/test';
import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { grantAdmin } from '../support/database.ts';
import { fillSignup, newPerson, signUpAndConfirm, verifyPhone } from '../support/journeys.ts';
import { publishListing } from '../support/listings.ts';
import { expectNoSideScroll, phone } from '../support/mobile.ts';
import { messagesFor, waitForCode, waitForMessage } from '../support/outbox.ts';
import {
  approveDossier,
  submitInternationalLicense,
  submitPassport,
} from '../support/verification.ts';

// Next.js garde la page précédente, masquée, dans le document : les textes sont cherchés parmi les
// éléments visibles seulement.

// Jours au fuseau du Bénin, celui du calendrier des annonces et du départ des locations.
const beninDay = (offsetDays: number) => {
  const day = new Date(Date.now() + 3_600_000);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
};

async function openReceived(page: Page, renterName: string) {
  await page
    .getByRole('navigation', { name: 'Espace compte' })
    .getByRole('link', { name: 'Demandes reçues' })
    .click();
  await page
    .getByRole('link', { name: new RegExp(renterName) })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: `Demande de ${renterName}` })).toBeVisible();
}

test('une réservation, de l’inscription du locataire depuis la fiche à l’annulation par le propriétaire', async ({
  browser,
}) => {
  // Deux personnes vérifiées, une annonce publiée et quatre examens avant la première demande.
  test.setTimeout(300_000);
  const admin = newPerson('Admin');
  const koffi = newPerson('Koffi');
  const aicha = newPerson('Aïcha');
  const adminPage = await newVisitorPage(browser);
  const ownerPage = await newVisitorPage(browser);
  const renterPage = await newVisitorPage(browser, phone);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);
  await signUpAndConfirm(ownerPage, koffi);
  const vehicleId = await publishListing(
    ownerPage,
    adminPage,
    koffi,
    `AB ${String(Date.now()).slice(-4)} RB`,
    // Modèle propre à ce parcours : les annonces des autres parcours restent seules dans leurs recherches.
    'Corolla',
  );

  // Plus de 48 h avant le départ ; 7 jours avec la réduction à la semaine de l'annonce (10 %).
  const startsOn = beninDay(10);
  const endsOn = beninDay(16);
  const listingUrl = `/vehicules/${vehicleId}?debut=${startsOn}&fin=${endsOn}`;

  // CU-RES-01 : un visiteur clique sur « Demander à réserver », s'inscrit et revient au récapitulatif.
  await renterPage.goto(listingUrl);
  await renterPage.getByRole('link', { name: 'Demander à réserver' }).click();
  await expect(renterPage).toHaveURL(/\/inscription\?suite=/);
  const sentAfter = await fillSignup(renterPage, aicha, renterPage.url());
  await renterPage
    .getByLabel('Code reçu par e-mail')
    .fill(await waitForCode(aicha.email, sentAfter));
  await renterPage.getByRole('button', { name: 'Confirmer mon adresse' }).click();
  await expect(renterPage.getByRole('heading', { name: 'Demande de réservation' })).toBeVisible();
  const summaryUrl = renterPage.url();
  expect(summaryUrl).toContain(`/compte/reserver/${vehicleId}?debut=${startsOn}&fin=${endsOn}`);
  await expectNoSideScroll(renterPage);

  const send = renterPage.getByRole('button', { name: /^Envoyer la demande · 157\s500 FCFA$/ });
  await expect(send).toBeDisabled();
  await renterPage
    .getByRole('textbox', { name: 'Message au propriétaire' })
    .fill('Mariage à Ouidah, je conduis.');
  await verifyPhone(renterPage, aicha);

  // Pièces envoyées depuis la vérification, puis retour à la réservation.
  await renterPage.getByRole('link', { name: 'Faire vérifier ma pièce d’identité' }).click();
  await submitPassport(renterPage);
  await submitInternationalLicense(renterPage);
  await renterPage.getByRole('link', { name: 'Revenir à ma réservation' }).click();
  await expect(
    renterPage.getByText(/Vos pièces sont en cours d’examen/).filter({ visible: true }),
  ).toBeVisible();
  const renterName = `${aicha.firstName} ${aicha.lastName}`;
  await approveDossier(adminPage, renterName, 'Pièce d’identité · Passeport');
  await approveDossier(adminPage, renterName, 'Permis de conduire · Permis international');

  await renterPage.goto(summaryUrl);
  await expect(renterPage.getByRole('textbox', { name: 'Message au propriétaire' })).toHaveValue(
    'Mariage à Ouidah, je conduis.',
  );
  await send.click();
  await expect(
    renterPage.getByText(/^Demande envoyée à Koffi D\./).filter({ visible: true }),
  ).toBeVisible();
  await expectNoSideScroll(renterPage);
  const bookingUrl = new URL(renterPage.url()).pathname;
  await waitForMessage(koffi.email, /Aïcha D\. souhaite louer votre Toyota Corolla/);

  // CU-RES-02 : le propriétaire voit le locataire vérifié et le montant versé, puis accepte.
  await openReceived(ownerPage, renterName);
  await expect(
    ownerPage.getByText('« Mariage à Ouidah, je conduis. »').filter({ visible: true }),
  ).toBeVisible();
  await expect(ownerPage.getByRole('list', { name: 'Vérifications du locataire' })).toContainText(
    'Identité vérifiée',
  );
  await expect(
    ownerPage.getByText('Versement au départ').filter({ visible: true }).locator('..'),
  ).toContainText(/141\s750 FCFA/);
  await ownerPage.getByRole('button', { name: 'Accepter la demande' }).click();
  await expect(
    ownerPage.getByText(/^Demande acceptée : les dates sont bloquées/).filter({ visible: true }),
  ).toBeVisible();
  await waitForMessage(aicha.email, /Koffi D\. accepte votre demande/);

  // Les dates acceptées apparaissent dans le calendrier du véhicule et ne sont plus proposées.
  await ownerPage.getByRole('link', { name: 'Toyota Corolla 2019' }).click();
  const calendar = ownerPage.getByRole('region', { name: 'Calendrier' });
  if (startsOn.slice(0, 7) !== beninDay(0).slice(0, 7)) {
    await calendar.getByRole('button', { name: 'Mois suivant' }).click();
  }
  await expect(calendar.getByRole('link', { name: 'Voir la réservation' })).toBeVisible();
  await expect(calendar.getByRole('button', { name: 'Débloquer' })).toHaveCount(0);

  await renterPage.goto(bookingUrl);
  await expect(renterPage.getByText('Acceptée, à payer').filter({ visible: true })).toBeVisible();
  await renterPage.goto(listingUrl);
  await expect(
    renterPage.getByText('Ce véhicule n’est pas libre sur ces dates.').filter({ visible: true }),
  ).toBeVisible();

  // CU-RES-03 : le propriétaire annule avec un motif ; les dates sont de nouveau libres.
  await calendar.getByRole('link', { name: 'Voir la réservation' }).click();
  await ownerPage.getByRole('link', { name: 'Annuler la réservation' }).click();
  await ownerPage.getByRole('button', { name: 'Confirmer l’annulation' }).click();
  await expect(ownerPage.getByText('Choisissez un motif.').filter({ visible: true })).toBeVisible();
  await ownerPage.getByLabel('Motif de l’annulation').selectOption({ label: 'Panne ou accident' });
  await ownerPage.getByRole('button', { name: 'Confirmer l’annulation' }).click();
  await expect(
    ownerPage
      .getByText(/^Vous avez annulé cette réservation \(panne ou accident\)/)
      .filter({ visible: true }),
  ).toBeVisible();

  await renterPage.goto(bookingUrl);
  await expect(
    renterPage
      .getByText(/^Koffi D\. a annulé cette réservation \(panne ou accident\)/)
      .filter({ visible: true }),
  ).toBeVisible();
  await waitForMessage(aicha.email, /Koffi D\. a annulé votre réservation/);

  // Le locataire redemande les mêmes dates, puis retire sa demande sans frais.
  await renterPage.goto(listingUrl);
  await renterPage.getByRole('link', { name: 'Demander à réserver' }).click();
  await send.click();
  await expect(
    renterPage.getByText(/^Demande envoyée à Koffi D\./).filter({ visible: true }),
  ).toBeVisible();
  await renterPage.getByRole('link', { name: 'Retirer ma demande' }).click();
  await expect(
    renterPage.getByText(/l’annulation est gratuite/).filter({ visible: true }),
  ).toBeVisible();
  await renterPage.getByRole('button', { name: 'Retirer ma demande' }).click();
  await expect(
    renterPage.getByText('Annulée', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await waitForMessage(koffi.email, /Aïcha D\. a retiré sa demande/);

  await ownerPage
    .getByRole('navigation', { name: 'Espace compte' })
    .getByRole('link', { name: 'Demandes reçues' })
    .click();
  await ownerPage.getByRole('link', { name: 'Toutes' }).click();
  await expect(ownerPage.getByRole('link', { name: new RegExp(renterName) })).toHaveCount(2);

  // Les réservations prévient dans l'application et par e-mail, jamais par SMS : seul le code de
  // vérification du numéro a été envoyé par SMS à chacun.
  for (const person of [koffi, aicha]) {
    const sms = (await messagesFor(person.phone)).filter(({ channel }) => channel === 'sms');
    expect(sms, `SMS reçus par ${person.firstName}`).toHaveLength(1);
  }
});
