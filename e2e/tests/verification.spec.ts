import { expect, type Page, test } from '@playwright/test';
import { grantAdmin } from '../support/database.ts';
import { newPerson, signUpAndConfirm } from '../support/journeys.ts';
import { lastMessageTo } from '../support/outbox.ts';

// Plus petite image PNG valide (1 × 1 pixel).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const image = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });
const inFiveYears = `${new Date().getUTCFullYear() + 5}-05-14`;

async function sendPassport(page: Page) {
  await page.goto('/compte/verification');
  const identity = page.getByRole('region', { name: 'Pièce d’identité' });
  await identity.getByLabel('Type de pièce').selectOption('PASSPORT');
  await identity.getByLabel(/^Page photo/).setInputFiles(image('passeport.png'));
  await identity.getByLabel(/^Selfie/).setInputFiles(image('selfie.png'));
  await expect(identity.getByText('Fichier envoyé')).toHaveCount(2);
  await identity.getByLabel(/Date d’expiration/).fill(inFiveYears);
  await identity.getByRole('button', { name: 'Envoyer pour vérification' }).click();
  await expect(identity.getByText(/en cours de vérification par notre équipe/)).toBeVisible();
}

async function openDossier(page: Page, applicant: string) {
  await page.goto('/compte/administration/verifications');
  await page.getByRole('link', { name: new RegExp(applicant) }).click();
  await expect(page.getByRole('heading', { name: 'Pièce d’identité · Passeport' })).toBeVisible();
}

test('une pièce refusée avec un motif, renvoyée, puis validée par un administrateur', async ({
  browser,
}) => {
  const aicha = newPerson('Aïcha');
  const admin = newPerson('Admin');
  const aichaPage = await (await browser.newContext()).newPage();
  const adminPage = await (await browser.newContext()).newPage();

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);

  await signUpAndConfirm(aichaPage, aicha);
  await sendPassport(aichaPage);

  await openDossier(adminPage, `${aicha.firstName} ${aicha.lastName}`);
  await expect(adminPage.getByRole('img', { name: 'Selfie' })).toBeAttached();
  await adminPage.getByLabel('Motif du refus').selectOption('UNREADABLE');
  await adminPage.getByLabel(/Message à la personne/).fill('La photo est floue.');
  await adminPage.getByRole('button', { name: 'Refuser le dossier' }).click();
  await expect(adminPage.getByText('Aucun dossier à examiner.')).toBeVisible();

  await aichaPage.goto('/compte/notifications');
  const nav = aichaPage.getByRole('navigation', { name: 'Espace compte' });
  await expect(nav.getByRole('link', { name: 'Notifications 1 non lue' })).toBeVisible();
  await expect(
    aichaPage.getByText(/Motif : pièce illisible\. « La photo est floue\. »/),
  ).toBeVisible();
  await expect
    .poll(async () => (await lastMessageTo(aicha.email))?.text ?? '')
    .toContain('Motif : pièce illisible.');

  await aichaPage.getByRole('link', { name: 'Voir' }).click();
  await expect(aichaPage).toHaveURL(/\/compte\/verification#identite$/);
  await expect(nav.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await sendPassport(aichaPage);

  await openDossier(adminPage, `${aicha.firstName} ${aicha.lastName}`);
  await adminPage.getByRole('button', { name: 'Valider le dossier' }).click();
  await expect(adminPage.getByText('Aucun dossier à examiner.')).toBeVisible();

  await aichaPage.goto('/compte/verification');
  await expect(
    aichaPage
      .getByRole('region', { name: 'Pièce d’identité' })
      .getByText('Vérifiée', { exact: true }),
  ).toBeVisible();
  await aichaPage.goto('/compte/notifications');
  await expect(
    aichaPage.getByRole('heading', { name: 'Non lue : Pièce d’identité vérifiée' }),
  ).toBeVisible();
});

test('l’espace des vérifications reste fermé à un compte sans rôle administrateur', async ({
  page,
}) => {
  await signUpAndConfirm(page, newPerson('Brice'));
  const nav = page.getByRole('navigation', { name: 'Espace compte' });
  await expect(nav.getByRole('link', { name: 'Vérifications' })).toHaveCount(0);
  await page.goto('/compte/administration/verifications');
  await expect(page.getByText('Cette page est réservée aux administrateurs.')).toBeVisible();
});
