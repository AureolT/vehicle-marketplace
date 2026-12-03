import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { grantAdmin } from '../support/database.ts';
import { newPerson, signUpAndConfirm } from '../support/journeys.ts';
import { lastMessageTo } from '../support/outbox.ts';
import { openDossier, sendPassport } from '../support/verification.ts';

const PASSPORT_DOSSIER = 'Pièce d’identité · Passeport';

test('une pièce refusée avec un motif, renvoyée, puis validée par un administrateur', async ({
  browser,
}) => {
  const aicha = newPerson('Aïcha');
  const admin = newPerson('Admin');
  const aichaPage = await newVisitorPage(browser);
  const adminPage = await newVisitorPage(browser);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);

  await signUpAndConfirm(aichaPage, aicha);
  await sendPassport(aichaPage);

  await openDossier(adminPage, `${aicha.firstName} ${aicha.lastName}`, PASSPORT_DOSSIER);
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

  await openDossier(adminPage, `${aicha.firstName} ${aicha.lastName}`, PASSPORT_DOSSIER);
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
  await expect(nav.getByRole('link', { name: 'Administration' })).toHaveCount(0);
  await page.goto('/compte/administration/verifications');
  await expect(page.getByText('Cette page est réservée aux administrateurs.')).toBeVisible();
});
