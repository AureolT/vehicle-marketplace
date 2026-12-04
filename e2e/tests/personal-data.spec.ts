import { grantAdmin } from '../support/database.ts';
import { expect, test } from '../support/fixtures.ts';
import { newPerson, PASSWORD, signUpAndConfirm } from '../support/journeys.ts';

test('Mes données : copie des données, puis suppression du compte', async ({ page }) => {
  const yao = newPerson('Yao');
  await signUpAndConfirm(page, yao);

  await page.goto('/compte/profil');
  await page.getByRole('link', { name: 'Gérer mes données' }).click();
  await expect(page.getByRole('heading', { name: 'Mes données' })).toBeVisible();

  await page.getByRole('button', { name: 'Demander une copie de mes données' }).click();
  await expect(page.getByText(/Copie en préparation depuis le/)).toBeVisible();
  // L'archive est préparée par la file des travaux : la page la propose une fois prête.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('button', { name: 'Télécharger ma copie' })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Supprimer définitivement mon compte' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByText(/Votre compte est supprimé/)).toBeVisible();

  await page.goto('/connexion');
  await page.getByLabel('E-mail ou téléphone').fill(yao.email);
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByText(/^Ce compte a été supprimé\./)).toBeVisible();
});

test('l’opératrice crée un code d’invitation et le retrouve dans la liste', async ({ page }) => {
  const admin = newPerson('Afi');
  await signUpAndConfirm(page, admin);
  await grantAdmin(admin.email);

  await page.goto('/compte/administration/invitations');
  await page.getByLabel('Libellé').fill('Propriétaires Cotonou');
  await page.getByLabel('Nombre de comptes').fill('30');
  await page.getByRole('button', { name: 'Créer le code' }).click();

  const code = page.getByLabel('Code d’invitation');
  await expect(code).toHaveText(/^DHN-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  const hint = (await code.textContent())!.slice(-4);
  await page.getByRole('button', { name: 'J’ai noté le code' }).click();

  await page.getByRole('link', { name: 'Propriétaires Cotonou' }).first().click();
  await expect(page.getByRole('heading', { name: /Propriétaires Cotonou/ })).toBeVisible();
  await expect(page.getByText(hint, { exact: true })).toBeVisible();
  await expect(page.getByText('0 sur 30', { exact: true })).toBeVisible();
});

test('les pages légales et l’aide sont accessibles depuis le pied de page', async ({ page }) => {
  for (const [link, heading] of [
    ['Aide', 'Comment pouvons-nous vous aider ?'],
    ['Conditions d’utilisation', 'Conditions d’utilisation'],
    ['Confidentialité', 'Politique de confidentialité'],
    ['Mentions légales', 'Mentions légales'],
  ] as const) {
    await page.goto('/');
    await page.getByRole('contentinfo').getByRole('link', { name: link }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});
