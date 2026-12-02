import { expect, type Page } from '@playwright/test';

// Plus petite image PNG valide (1 × 1 pixel).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export const image = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });

export const inYears = (years: number) => `${new Date().getUTCFullYear() + years}-05-14`;

export async function sendPassport(page: Page) {
  await page.goto('/compte/verification');
  await submitPassport(page);
}

// Depuis la page de vérification déjà ouverte (par exemple avec ?suite=… depuis une réservation).
export async function submitPassport(page: Page) {
  const identity = page.getByRole('region', { name: 'Pièce d’identité' });
  await identity.getByLabel('Type de pièce').selectOption('PASSPORT');
  await identity.getByLabel(/^Page photo/).setInputFiles(image('passeport.png'));
  await identity.getByLabel(/^Selfie/).setInputFiles(image('selfie.png'));
  await expect(identity.getByText('Fichier envoyé')).toHaveCount(2);
  await identity.getByLabel(/Date d’expiration/).fill(inYears(5));
  await identity.getByRole('button', { name: 'Envoyer pour vérification' }).click();
  await expect(identity.getByText(/en cours de vérification par notre équipe/)).toBeVisible();
}

export async function openDossier(page: Page, applicant: string, heading: string) {
  await page.goto('/compte/administration/verifications');
  await page
    .getByRole('link', { name: new RegExp(applicant) })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
}

export async function submitInternationalLicense(page: Page) {
  const license = page.getByRole('region', { name: 'Permis de conduire' });
  await license.getByLabel('Type de pièce').selectOption('INTERNATIONAL_DRIVER_LICENSE');
  await license.getByLabel(/^Page principale/).setInputFiles(image('permis.png'));
  await expect(license.getByText('Fichier envoyé')).toHaveCount(1);
  await license.getByLabel(/Date d’expiration/).fill(inYears(3));
  await license.getByRole('button', { name: 'Envoyer pour vérification' }).click();
  await expect(license.getByText(/en cours de vérification par notre équipe/)).toBeVisible();
}

export async function approveDossier(adminPage: Page, applicant: string, heading: string) {
  await openDossier(adminPage, applicant, heading);
  await adminPage.getByRole('button', { name: 'Valider le dossier' }).click();
  await expect(adminPage).toHaveURL(/\/compte\/administration\/verifications$/);
}
