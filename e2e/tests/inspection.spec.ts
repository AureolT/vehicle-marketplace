import type { Page } from '@playwright/test';
import { grantAdmin } from '../support/database.ts';
import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { fillSignup, newPerson, signUpAndConfirm, verifyPhone } from '../support/journeys.ts';
import { publishListing } from '../support/listings.ts';
import { expectNoSideScroll, phone } from '../support/mobile.ts';
import { waitForCode, waitForMessage } from '../support/outbox.ts';
import {
  approveDossier,
  image,
  submitInternationalLicense,
  submitPassport,
} from '../support/verification.ts';

// Phase 7 : contrat figé au paiement, état des lieux de départ (différence signalée, puis signature
// avec un code SMS sur le téléphone du loueur), état des lieux de retour avec une retenue acceptée.

const beninDay = (offsetDays: number) => {
  const day = new Date(Date.now() + 3_600_000);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
};

const VIEWS = [
  'Avant',
  'Arrière',
  'Côté gauche',
  'Côté droit',
  'Tableau de bord',
  'Intérieur avant',
  'Intérieur arrière',
  'Coffre',
];

const pdf = {
  name: 'devis.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n%%EOF'),
};

const visible = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();

// Les 8 vues, prises une à une (chaque envoi bloque les autres cases le temps de l'envoi).
async function shootViews(page: Page) {
  for (const view of VIEWS) {
    await page.getByLabel(`Prendre la photo : ${view}`).setInputFiles(image(`${view}.png`));
    await expect(page.getByLabel(`Reprendre la photo : ${view}`)).toBeAttached();
  }
  await expect(page.getByRole('heading', { name: 'Photos (8 / 8)' })).toBeVisible();
}

test('contrat, état des lieux de départ et de retour, caution', async ({ browser }) => {
  test.setTimeout(420_000);
  const admin = newPerson('Admin');
  const koffi = newPerson('Koffi');
  const aicha = newPerson('Aïcha');
  const adminPage = await newVisitorPage(browser);
  const ownerPage = await newVisitorPage(browser, phone);
  const renterPage = await newVisitorPage(browser, phone);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);
  await signUpAndConfirm(ownerPage, koffi);
  const vehicleId = await publishListing(
    ownerPage,
    adminPage,
    koffi,
    `AE ${String(Date.now()).slice(-4)} RB`,
    'Corolla',
    { 'Caution (FCFA)': '100 000', 'Kilomètres par jour': '200' },
  );

  // Compte de versement du loueur : y arrivent le prix de la location, puis la retenue.
  await ownerPage.goto('/compte/versements');
  await ownerPage.getByRole('button', { name: 'Ajouter un compte de versement' }).click();
  await ownerPage.getByRole('radio', { name: 'Moov Money' }).check();
  await ownerPage
    .getByRole('textbox', { name: /^Numéro qui recevra les versements/ })
    .fill('0195550000');
  await ownerPage.getByLabel(/^Nom du titulaire/).fill('Koffi Dossou');
  const payoutCodeAfter = new Date();
  await ownerPage.getByRole('button', { name: 'Recevoir un code' }).click();
  await ownerPage
    .getByLabel(/^Code reçu par SMS/)
    .fill(await waitForCode(koffi.phone, payoutCodeAfter));
  await ownerPage.getByRole('button', { name: 'Enregistrer le compte' }).click();
  await expect(visible(ownerPage, 'Au nom de Koffi Dossou')).toBeVisible();

  // Locataire vérifié (numéro compris, pour la signature par code), demande qui part demain.
  const sentAfter = await fillSignup(
    renterPage,
    aicha,
    `/compte/reserver/${vehicleId}?debut=${beninDay(1)}&fin=${beninDay(7)}`,
  );
  await renterPage
    .getByLabel('Code reçu par e-mail')
    .fill(await waitForCode(aicha.email, sentAfter));
  await renterPage.getByRole('button', { name: 'Confirmer mon adresse' }).click();
  await expect(renterPage.getByRole('heading', { name: 'Demande de réservation' })).toBeVisible();
  const summaryUrl = renterPage.url();
  await verifyPhone(renterPage, aicha);
  await renterPage.getByRole('link', { name: 'Faire vérifier ma pièce d’identité' }).click();
  await submitPassport(renterPage);
  await submitInternationalLicense(renterPage);
  const renterName = `${aicha.firstName} ${aicha.lastName}`;
  await approveDossier(adminPage, renterName, 'Pièce d’identité · Passeport');
  await approveDossier(adminPage, renterName, 'Permis de conduire · Permis international');
  await renterPage.goto(summaryUrl);
  await renterPage.getByRole('button', { name: /^Envoyer la demande/ }).click();
  await expect(visible(renterPage, /^Demande envoyée à Koffi D\./)).toBeVisible();
  const bookingUrl = new URL(renterPage.url()).pathname;
  const bookingId = bookingUrl.split('/').at(-1)!;

  // CU-CON-01 : le loueur voit le projet de contrat avant d'accepter.
  await ownerPage.goto(`/compte/demandes/${bookingId}`);
  await expect(
    visible(ownerPage, /En acceptant, vous acceptez le contrat de location/),
  ).toBeVisible();
  await ownerPage.getByRole('link', { name: 'Voir le projet de contrat' }).click();
  await expect(ownerPage.getByRole('heading', { name: 'Contrat de location' })).toBeVisible();
  await expect(visible(ownerPage, /^Projet : le contrat sera figé au paiement/)).toBeVisible();
  await expectNoSideScroll(ownerPage);
  await ownerPage.getByRole('link', { name: 'La réservation' }).click();
  await ownerPage.getByRole('button', { name: 'Accepter la demande' }).click();
  await expect(visible(ownerPage, /^Demande acceptée : les dates sont bloquées/)).toBeVisible();

  // Paiement Mobile Money (simulé) : le contrat est figé, accepté par les deux parties.
  await renterPage.goto(`${bookingUrl}/paiement`);
  await expect(
    visible(renterPage, /En payant, vous acceptez le contrat de location/),
  ).toBeVisible();
  await renterPage.getByRole('textbox', { name: /^Numéro Mobile Money/ }).fill('0197550000');
  await renterPage.getByRole('button', { name: /^Payer / }).click();
  await expect(renterPage.getByRole('heading', { name: 'Réservation confirmée' })).toBeVisible({
    timeout: 30_000,
  });
  await renterPage.goto(bookingUrl);
  const contract = renterPage.getByRole('region', { name: 'Contrat de location' });
  await expect(contract).toContainText('Accepté par les deux parties');
  const pdfResponse = await renterPage.request.get(`/api/v1/bookings/${bookingId}/contract/pdf`);
  expect(pdfResponse.headers()['content-type']).toBe('application/pdf');
  expect((await pdfResponse.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await contract.getByRole('link', { name: 'Lire le contrat' }).click();
  await expect(renterPage.getByRole('heading', { name: 'Conditions' })).toBeVisible();
  await expect(visible(renterPage, /^Empreinte SHA-256 : [0-9a-f]{64}$/)).toBeVisible();
  await expectNoSideScroll(renterPage);

  // CU-EDL-01 : le loueur fait l'état des lieux de départ sur son téléphone.
  await ownerPage.goto(`/compte/demandes/${bookingId}`);
  await ownerPage.getByRole('link', { name: 'Faire l’état des lieux' }).click();
  await expect(ownerPage.getByRole('heading', { name: 'État des lieux de départ' })).toBeVisible();
  await shootViews(ownerPage);
  await ownerPage.getByLabel('Kilométrage (km)').fill('84312');
  await ownerPage.getByLabel('Carburant').selectOption('THREE_QUARTERS');
  await ownerPage.getByLabel('Propreté').selectOption('CLEAN');
  await ownerPage.getByRole('checkbox', { name: 'Roue de secours' }).check();
  await ownerPage.getByRole('checkbox', { name: 'Cric' }).check();
  await ownerPage.getByLabel('Zone').fill('Pare-chocs arrière');
  await ownerPage.getByLabel('Description').fill('Rayure de 10 cm, côté droit');
  await ownerPage.getByRole('button', { name: 'Ajouter le dégât' }).click();
  await ownerPage
    .getByLabel('Photo du dégât : Pare-chocs arrière')
    .setInputFiles(image('degat.png'));
  await expect(ownerPage.getByAltText('Dégât : Pare-chocs arrière')).toBeAttached();
  await expectNoSideScroll(ownerPage);
  await ownerPage.getByRole('button', { name: 'Signer et envoyer au locataire' }).click();
  await expect(
    ownerPage.getByRole('heading', { name: 'En attente de la signature du locataire' }),
  ).toBeVisible();
  await waitForMessage(aicha.email, /L’état des lieux de départ .* est prêt/);

  // Le locataire signale une différence : l'état des lieux revient au loueur.
  await renterPage.goto(bookingUrl);
  await renterPage.getByRole('link', { name: 'Vérifier et signer' }).click();
  await expect(visible(renterPage, /^84\s312 km$/)).toBeVisible();
  await renterPage.getByRole('button', { name: 'Signaler une différence' }).click();
  await renterPage
    .getByLabel('Ce qui ne correspond pas')
    .fill('Le rétroviseur gauche est fissuré.');
  await renterPage.getByRole('button', { name: 'Envoyer au loueur' }).click();
  await expect(visible(renterPage, /Le loueur corrige l’état des lieux/)).toBeVisible();
  await waitForMessage(koffi.email, /signale une différence/);

  // Le loueur ajoute le dégât, renvoie, puis fait signer avec le code reçu par la locataire.
  await ownerPage.reload();
  await expect(visible(ownerPage, '« Le rétroviseur gauche est fissuré. »')).toBeVisible();
  await ownerPage.getByLabel('Zone').fill('Rétroviseur gauche');
  await ownerPage.getByLabel('Description').fill('Fissuré');
  await ownerPage.getByRole('button', { name: 'Ajouter le dégât' }).click();
  await ownerPage
    .getByLabel('Photo du dégât : Rétroviseur gauche')
    .setInputFiles(image('retroviseur.png'));
  await expect(ownerPage.getByAltText('Dégât : Rétroviseur gauche')).toBeAttached();
  await ownerPage.getByRole('button', { name: 'Signer et envoyer au locataire' }).click();
  const codeAfter = new Date();
  await ownerPage.getByRole('button', { name: /^Faire signer avec un code envoyé au / }).click();
  await ownerPage
    .getByLabel('Code reçu par le locataire')
    .fill(await waitForCode(aicha.phone, codeAfter));
  await ownerPage.getByRole('button', { name: 'Valider la signature' }).click();
  await expect(visible(ownerPage, /^Signé le .*, avec un code SMS\.$/)).toBeVisible();
  await waitForMessage(koffi.email, /a signé l’état des lieux de départ/);

  await renterPage.goto(bookingUrl);
  await expect(visible(renterPage, 'En cours')).toBeVisible();

  // CU-EDL-02 : retour, avec une retenue de 25 000 FCFA et son devis.
  await ownerPage.goto(`/compte/demandes/${bookingId}`);
  await ownerPage
    .getByRole('listitem')
    .filter({ hasText: 'État des lieux de retour' })
    .getByRole('link', { name: 'Faire l’état des lieux' })
    .click();
  await expect(ownerPage.getByRole('heading', { name: 'État des lieux de retour' })).toBeVisible();
  await shootViews(ownerPage);
  await ownerPage.getByLabel('Kilométrage (km)').fill('85498');
  await ownerPage.getByLabel('Carburant').selectOption('HALF');
  await ownerPage.getByLabel('Propreté').selectOption('CLEAN');
  await ownerPage.getByLabel('Zone').fill('Portière arrière droite');
  await ownerPage.getByLabel('Description').fill('Rayure de 15 cm');
  await ownerPage.getByRole('button', { name: 'Ajouter le dégât' }).click();
  await ownerPage
    .getByLabel('Photo du dégât : Portière arrière droite')
    .setInputFiles(image('portiere.png'));
  await expect(ownerPage.getByAltText('Dégât : Portière arrière droite')).toBeAttached();
  await ownerPage.getByLabel('Demander une retenue sur la caution').check();
  await ownerPage.getByLabel(/^Montant retenu/).fill('25000');
  await ownerPage.getByLabel('Motif', { exact: true }).selectOption('DAMAGE');
  await ownerPage.getByLabel('Explication').fill('Réparation chez le carrossier');
  await ownerPage.getByLabel('Justificatif de la retenue (photo ou PDF)').setInputFiles(pdf);
  await expect(ownerPage.getByRole('link', { name: 'Ouvrir le PDF' })).toBeVisible();
  await ownerPage.getByRole('button', { name: 'Signer et envoyer au locataire' }).click();
  await expect(
    ownerPage.getByRole('heading', { name: 'En attente de la signature du locataire' }),
  ).toBeVisible();
  await waitForMessage(aicha.email, /Le loueur demande une retenue de 25\s000 FCFA/);

  // La locataire compare, voit ce qui lui sera rendu et accepte.
  await renterPage.goto(bookingUrl);
  await renterPage.getByRole('link', { name: 'Examiner' }).click();
  await expect(visible(renterPage, /^1\s186 km sur [\d\s]+ km inclus$/)).toBeVisible();
  const deposit = renterPage.getByRole('region', { name: 'Caution' });
  await expect(deposit).toContainText('Restitué si vous acceptez');
  await expect(deposit).toContainText(/75\s000 FCFA/);
  await expect(renterPage.getByRole('link', { name: 'Voir le justificatif (PDF)' })).toBeVisible();
  await expectNoSideScroll(renterPage);
  await renterPage.getByRole('button', { name: 'J’accepte et je signe' }).click();
  await expect(visible(renterPage, /^Accepté le .*, dans l’application\.$/)).toBeVisible();
  await waitForMessage(aicha.email, /75\s000 FCFA de votre caution vous sont rendus/);
  await waitForMessage(koffi.email, /Votre retenue de 25\s000 FCFA est en route/);

  await renterPage.goto(bookingUrl);
  await expect(visible(renterPage, 'Terminée')).toBeVisible();
  await ownerPage.goto('/compte/versements');
  await expect(
    ownerPage.getByRole('listitem').filter({ hasText: 'Retenue sur la caution' }),
  ).toContainText(/25\s000 FCFA/);
});
