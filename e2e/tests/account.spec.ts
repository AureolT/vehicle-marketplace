import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import {
  createSelfManagedAgency,
  fillSignup,
  logout,
  newPerson,
  PASSWORD,
  signUpAndConfirm,
} from '../support/journeys.ts';
import { waitForCode } from '../support/outbox.ts';

test('inscription par e-mail, puis création d’une agence avec vérification du numéro', async ({
  page,
}) => {
  const koffi = newPerson('Koffi');
  await signUpAndConfirm(page, koffi);
  await expect(page.getByText(`Bienvenue sur Dohoun, ${koffi.firstName} !`)).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Espace compte' });
  await expect(nav.getByRole('link')).toHaveText([
    'Mon compte',
    'Mes réservations',
    'Avis',
    'Profil',
    'Notifications',
  ]);

  await page.getByRole('link', { name: /Je représente une agence/ }).click();
  await createSelfManagedAgency(page, koffi, 'Cotonou Auto Location');
  await expect(page.getByText('Vous êtes titulaire et gérant')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Cotonou Auto Location' })).toBeVisible();

  await nav.getByRole('link', { name: 'Mon compte' }).click();
  await expect(page.getByRole('list', { name: 'Vos rôles' })).toContainText(
    'Titulaire — Cotonou Auto Location',
  );
  await expect(page.getByRole('list', { name: 'Vos rôles' })).toContainText(
    'Gérant — Cotonou Auto Location',
  );
});

test('une connexion avant d’avoir confirmé l’e-mail demande le code', async ({ page }) => {
  const awa = newPerson('Awa');
  const sentAfter = await fillSignup(page, awa);

  await page.goto('/connexion');
  await page.getByLabel('E-mail ou téléphone').fill(awa.email);
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();

  await page.getByLabel('Code reçu par e-mail').fill(await waitForCode(awa.email, sentAfter));
  await page.getByRole('button', { name: 'Confirmer mon adresse' }).click();
  await expect(page).toHaveURL('/compte');
  await expect(page.getByRole('heading', { name: `Bonjour ${awa.firstName}` })).toBeVisible();
});

test('mot de passe oublié par e-mail', async ({ page }) => {
  const sena = newPerson('Sena');
  await signUpAndConfirm(page, sena);
  await logout(page);

  await page.goto('/mot-de-passe-oublie');
  await page.getByLabel('E-mail ou téléphone').fill(sena.email);
  const sentAfter = new Date();
  await page.getByRole('button', { name: 'Recevoir le code' }).click();
  await page.getByLabel('Code reçu par e-mail').fill(await waitForCode(sena.email, sentAfter));
  await page.getByLabel('Nouveau mot de passe').fill('NouveauSecret2027');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Mot de passe modifié. Vous pouvez vous connecter.')).toBeVisible();

  await page.getByLabel('E-mail ou téléphone').fill(sena.email);
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill('NouveauSecret2027');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL('/compte');
});

test('une page protégée renvoie vers la connexion, puis y revient', async ({ page, browser }) => {
  const yao = newPerson('Yao');
  await signUpAndConfirm(page, yao);

  const visitor = await newVisitorPage(browser);
  await visitor.goto('/compte/profil');
  await expect(visitor).toHaveURL(/\/connexion\?suite=%2Fcompte%2Fprofil$/);
  await visitor.getByLabel('E-mail ou téléphone').fill(yao.email);
  await visitor.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
  await visitor.getByRole('button', { name: 'Se connecter' }).click();
  await expect(visitor).toHaveURL('/compte/profil');
  await visitor.close();
});

test('les champs refusent un e-mail mal formé et les lettres dans un numéro', async ({ page }) => {
  await page.goto('/inscription');
  await page.getByLabel('E-mail').fill('aicha@');
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).focus();
  await expect(
    page.getByText('Saisissez une adresse email valide (ex. nom@domaine.bj).'),
  ).toBeVisible();

  const rodrigue = newPerson('Rodrigue');
  await signUpAndConfirm(page, rodrigue);
  await page.goto('/compte/profil');
  const phone = page.getByRole('textbox', { name: 'Numéro de mobile', exact: true });
  await phone.pressSequentially('0197a');
  await expect(phone).toHaveValue('0197');
  await expect(page.getByText('Le numéro ne doit contenir que des chiffres.')).toBeVisible();
});
