import { expect, type Page } from '@playwright/test';
import { waitForCode } from './outbox.ts';

export const PASSWORD = 'MonVoyage2026!';

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

export function newPerson(firstName = 'Aïcha') {
  const digits = String(Date.now() * 10 + (counter++ % 10)).slice(-6);
  return {
    firstName,
    lastName: 'Dossou',
    email: `${firstName
      .normalize('NFD')
      .replace(/[^a-z]/gi, '')
      .toLowerCase()}.${unique()}@example.com`,
    nationalPhone: `0197${digits}`,
    phone: `+2290197${digits}`,
  };
}

export type Person = ReturnType<typeof newPerson>;

export async function fillSignup(page: Page, person: Person, path = '/inscription') {
  await page.goto(path);
  await page.getByLabel('Prénom').fill(person.firstName);
  await page.getByRole('textbox', { name: 'Nom', exact: true }).fill(person.lastName);
  await page.getByLabel('E-mail').fill(person.email);
  await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
  const sentAfter = new Date();
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByLabel('Code reçu par e-mail')).toBeVisible();
  return sentAfter;
}

export async function signUpAndConfirm(page: Page, person: Person) {
  const sentAfter = await fillSignup(page, person);
  await page.getByLabel('Code reçu par e-mail').fill(await waitForCode(person.email, sentAfter));
  await page.getByRole('button', { name: 'Confirmer mon adresse' }).click();
  await expect(
    page.getByRole('heading', { name: `Bienvenue, ${person.firstName} !` }),
  ).toBeVisible();
}

export async function verifyPhone(page: Page, person: Person) {
  const sentAfter = new Date();
  await page
    .getByRole('textbox', { name: 'Numéro de mobile', exact: true })
    .fill(person.nationalPhone);
  await page.getByRole('button', { name: 'Recevoir un code par SMS' }).click();
  await page.getByLabel('Code reçu par SMS').fill(await waitForCode(person.phone, sentAfter));
  await page.getByRole('button', { name: 'Vérifier' }).click();
}

export async function createSelfManagedAgency(page: Page, person: Person, name: string) {
  await page.goto('/compte/agences/nouvelle');
  await expect(page.getByRole('heading', { name: 'Vérifiez d’abord votre numéro' })).toBeVisible();
  await verifyPhone(page, person);
  await page.getByLabel('Nom de l’agence').fill(name);
  await page.getByLabel('Ville').fill('Cotonou');
  await page
    .getByRole('textbox', { name: 'Téléphone de l’agence', exact: true })
    .fill('0121300000');
  await page.getByRole('button', { name: 'Créer l’agence' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

export async function logout(page: Page) {
  await page.goto('/compte');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL('/');
}
