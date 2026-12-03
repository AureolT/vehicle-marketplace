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

// Paiements en local : le fournisseur de développement simule FeexPay. Un numéro qui finit par 00
// est accepté (comme dans le bac à sable de FeexPay) quelques secondes après la demande.

const beninDay = (offsetDays: number) => {
  const day = new Date(Date.now() + 3_600_000);
  day.setUTCDate(day.getUTCDate() + offsetDays);
  return day.toISOString().slice(0, 10);
};

const visible = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();

async function acceptRequest(ownerPage: Page, renterName: string) {
  await ownerPage.goto('/compte/demandes');
  await ownerPage
    .getByRole('link', { name: new RegExp(renterName) })
    .first()
    .click();
  await ownerPage.getByRole('button', { name: 'Accepter la demande' }).click();
  await expect(visible(ownerPage, /^Demande acceptée : les dates sont bloquées/)).toBeVisible();
}

async function requestBooking(renterPage: Page, vehicleId: string, from: number) {
  await renterPage.goto(
    `/vehicules/${vehicleId}?debut=${beninDay(from)}&fin=${beninDay(from + 6)}`,
  );
  await renterPage.getByRole('link', { name: 'Demander à réserver' }).click();
  await renterPage.getByRole('button', { name: /^Envoyer la demande/ }).click();
  await expect(visible(renterPage, /^Demande envoyée à Koffi D\./)).toBeVisible();
  return new URL(renterPage.url()).pathname;
}

// Recharge la page jusqu'à ce que le texte apparaisse : les virements partent par la file, et leur
// état est redemandé à l'agrégateur 30 s après l'envoi.
async function waitAfterReload(page: Page, locator: () => ReturnType<Page['getByText']>) {
  await expect
    .poll(
      async () => {
        await page.reload();
        await page.waitForLoadState('networkidle');
        return locator().count();
      },
      { timeout: 120_000, intervals: [5_000] },
    )
    .toBeGreaterThan(0);
}

test('paiement Mobile Money et carte, remboursements et versement au loueur', async ({
  browser,
}) => {
  test.setTimeout(420_000);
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
    `AC ${String(Date.now()).slice(-4)} RB`,
    'Yaris',
  );

  // CU-PAI-04 : le propriétaire enregistre son compte de versement avec un code SMS.
  await ownerPage.goto('/compte/versements');
  await ownerPage.getByRole('button', { name: 'Ajouter un compte de versement' }).click();
  await ownerPage.getByRole('radio', { name: 'Moov Money' }).check();
  await ownerPage
    .getByRole('textbox', { name: /^Numéro qui recevra les versements/ })
    .fill('0195550000');
  await ownerPage.getByLabel(/^Nom du titulaire/).fill('Koffi Dossou');
  const codeAfter = new Date();
  await ownerPage.getByRole('button', { name: 'Recevoir un code' }).click();
  await ownerPage.getByLabel(/^Code reçu par SMS/).fill(await waitForCode(koffi.phone, codeAfter));
  await ownerPage.getByRole('button', { name: 'Enregistrer le compte' }).click();
  await expect(visible(ownerPage, 'Au nom de Koffi Dossou')).toBeVisible();
  await waitForMessage(koffi.email, /Vos versements arriveront désormais sur votre Moov Money/);

  // Locataire vérifié, puis une demande qui part demain : annulée, elle sera tardive.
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
  const lateUrl = new URL(renterPage.url()).pathname;
  await acceptRequest(ownerPage, renterName);

  // CU-PAI-01 : paiement Mobile Money, validé « sur le téléphone » par le simulateur.
  await renterPage.goto(lateUrl);
  await renterPage.getByRole('link', { name: /^Payer / }).click();
  await expect(renterPage.getByRole('heading', { name: 'Paiement', exact: true })).toBeVisible();
  await expectNoSideScroll(renterPage);
  await expect(renterPage.getByRole('textbox', { name: /^Numéro Mobile Money/ })).toHaveValue(
    aicha.nationalPhone,
  );
  await renterPage.getByRole('textbox', { name: /^Numéro Mobile Money/ }).fill('0197550000');
  await renterPage.getByRole('button', { name: /^Payer / }).click();
  await expect(
    renterPage.getByRole('heading', { name: 'Confirmez sur votre téléphone' }),
  ).toBeVisible();
  await expect(renterPage.getByRole('heading', { name: 'Réservation confirmée' })).toBeVisible({
    timeout: 30_000,
  });
  await waitForMessage(koffi.email, /Aïcha D\. a payé la réservation/);
  await waitForMessage(aicha.email, /Votre paiement de .* est bien reçu/);

  // CU-PAI-02 et 03 : annulation tardive, remboursement vers le numéro qui a payé, et versement de la
  // part retenue au loueur (78 750 − 10 % = 70 875 FCFA).
  await renterPage.goto(lateUrl);
  await renterPage.getByRole('link', { name: 'Annuler la réservation' }).click();
  await expect(visible(renterPage, /^Moins de 48 h avant le départ/)).toBeVisible();
  await renterPage.getByRole('button', { name: 'Confirmer l’annulation' }).click();
  await expect(renterPage.getByRole('region', { name: 'Remboursement' })).toContainText(
    /Vers MTN Mobile Money \+229 01 97 •• •• 00/,
  );
  await waitAfterReload(renterPage, () =>
    renterPage.getByRole('region', { name: 'Remboursement' }).getByText('Remboursé'),
  );
  await waitForMessage(aicha.email, /Remboursement envoyé/);

  await ownerPage.goto('/compte/versements');
  const latePayout = ownerPage.getByRole('listitem').filter({ hasText: 'Annulation tardive' });
  await expect(latePayout).toContainText(/70\s875 FCFA/);
  await waitAfterReload(ownerPage, () =>
    ownerPage
      .getByRole('listitem')
      .filter({ hasText: 'Annulation tardive' })
      .getByText('Versé', { exact: true }),
  );
  await waitForMessage(koffi.email, /Versement envoyé : 70\s875 FCFA sur votre Moov Money/);

  // Paiement par carte : page sécurisée (simulée), retour sur le site, puis annulation : le locataire
  // choisit le réseau de son numéro vérifié pour le remboursement.
  const cardUrl = await requestBooking(renterPage, vehicleId, 12);
  await acceptRequest(ownerPage, renterName);
  await renterPage.goto(`${cardUrl}/paiement`);
  await renterPage.getByRole('radio', { name: /Carte bancaire/ }).check();
  await expect(visible(renterPage, /3,5 à 3,9 %/)).toBeVisible();
  await renterPage.getByRole('button', { name: /par carte$/ }).click();
  await renterPage.getByRole('button', { name: 'Payer (carte acceptée)' }).click();
  await expect(renterPage.getByRole('heading', { name: 'Réservation confirmée' })).toBeVisible({
    timeout: 30_000,
  });

  await renterPage.goto(cardUrl);
  await renterPage.getByRole('link', { name: 'Annuler la réservation' }).click();
  await expect(visible(renterPage, /tout vous est rendu/)).toBeVisible();
  await renterPage.getByRole('button', { name: 'Confirmer l’annulation' }).click();
  const refund = renterPage.getByRole('region', { name: 'Remboursement' });
  await expect(refund).toContainText('Réseau à choisir');
  await refund.getByRole('radio', { name: 'MTN Mobile Money' }).check();
  await refund.getByRole('button', { name: 'Recevoir mon remboursement' }).click();
  await expect(refund.getByText(/le remboursement repart/)).toBeVisible();
  await expectNoSideScroll(renterPage);

  // Seuls les codes passent par SMS : vérification du numéro, et compte de versement pour Koffi.
  const sms = async (to: string) =>
    (await messagesFor(to)).filter(({ channel }) => channel === 'sms').length;
  expect(await sms(koffi.phone)).toBe(2);
  expect(await sms(aicha.phone)).toBe(1);
});
