import { expect, type Page } from '@playwright/test';
import { type Person, verifyPhone } from './journeys.ts';
import { image, inYears, openDossier, sendPassport } from './verification.ts';

// Étapes d'un propriétaire particulier, de la vérification de son identité à la publication d'une annonce.
export async function becomeVerifiedOwner(page: Page, adminPage: Page, person: Person) {
  await page.goto('/compte/profil');
  await verifyPhone(page, person);
  await page.getByRole('button', { name: 'Devenir propriétaire' }).click();
  await expect(page.getByText('Vous êtes propriétaire.')).toBeVisible();

  await sendPassport(page);
  await openDossier(
    adminPage,
    `${person.firstName} ${person.lastName}`,
    'Pièce d’identité · Passeport',
  );
  await adminPage.getByRole('button', { name: 'Valider le dossier' }).click();
  await expect(adminPage.getByText('Aucun dossier à examiner.')).toBeVisible();
}

// Champs en plus du formulaire (caution, kilomètres par jour…), par libellé.
export type ListingFields = Record<string, string>;

export async function createListing(
  page: Page,
  plate: string,
  model = 'RAV4',
  extra: ListingFields = {},
) {
  await page
    .getByRole('navigation', { name: 'Espace compte' })
    .getByRole('link', { name: 'Mes véhicules' })
    .click();
  await page.getByRole('link', { name: 'Ajouter un véhicule' }).click();
  const fill = (name: string, value: string) =>
    page.getByRole('textbox', { name, exact: true }).fill(value);
  await fill('Marque', 'Toyota');
  await fill('Modèle', model);
  await fill('Année', '2019');
  await fill('Couleur', 'Gris');
  await fill('Immatriculation', plate);
  await fill('Quartier', 'Fidjrossè');
  await fill('Prix par jour (FCFA)', '25 000');
  await fill('Réduction à la semaine (%)', '10');
  for (const [name, value] of Object.entries(extra)) await fill(name, value);
  await expect(page.getByRole('group', { name: 'Aperçu du prix pour le locataire' })).toContainText(
    /157\s500 FCFA/,
  );
  await page.getByRole('button', { name: 'Créer le brouillon' }).click();
  await expect(
    page.getByRole('heading', { name: `Toyota ${model} (2019)`, level: 1 }),
  ).toBeVisible();
}

export async function addRequiredPhotos(page: Page) {
  const photos = page.getByRole('region', { name: 'Photos' });
  for (const [index, name] of ['avant', 'arriere', 'cote', 'interieur'].entries()) {
    await photos.getByLabel(/^Ajouter une photo/).setInputFiles(image(`${name}.png`));
    await expect(photos.getByRole('img')).toHaveCount(index + 1);
  }
  await expect(photos.getByRole('img', { name: 'Avant (photo principale)' })).toBeVisible();
}

export async function sendDocuments(page: Page) {
  const card = page.getByRole('region', { name: 'Envoyer pour vérification' });
  await expect(card.getByText('✓ Pièce d’identité vérifiée')).toBeVisible();
  await expect(card.getByText('✓ Photos obligatoires ajoutées')).toBeVisible();
  for (const label of ['Carte grise', 'Attestation d’assurance', 'Visite technique']) {
    await card.getByLabel(new RegExp(`^${label}( \\*)?$`)).setInputFiles(image(`${label}.png`));
  }
  await expect(card.getByText('Fichier envoyé')).toHaveCount(3);
  await card.getByLabel('Assurance valable jusqu’au').fill(inYears(1));
  await card.getByLabel('Visite technique valable jusqu’au').fill(inYears(1));
  await card.getByRole('button', { name: 'Envoyer pour vérification' }).click();
  await expect(
    page.getByText(/En vérification : notre équipe examine les documents/),
  ).toBeVisible();
}

// Annonce publiée de bout en bout (identité, brouillon, photos, documents, examen) : identifiant du véhicule.
export async function publishListing(
  page: Page,
  adminPage: Page,
  owner: Person,
  plate: string,
  model = 'RAV4',
  extra: ListingFields = {},
) {
  await becomeVerifiedOwner(page, adminPage, owner);
  await createListing(page, plate, model, extra);
  await addRequiredPhotos(page);
  await sendDocuments(page);
  const vehicleId = new URL(page.url()).pathname.split('/').at(-1)!;
  await openDossier(adminPage, `${owner.firstName} ${owner.lastName}`, 'Véhicule');
  await adminPage.getByRole('button', { name: 'Valider le dossier' }).click();
  await expect(adminPage.getByText('Aucun dossier à examiner.')).toBeVisible();
  return vehicleId;
}
