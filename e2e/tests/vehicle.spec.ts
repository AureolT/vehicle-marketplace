import type { Page } from '@playwright/test';
import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { grantAdmin } from '../support/database.ts';
import { newPerson, type Person, signUpAndConfirm, verifyPhone } from '../support/journeys.ts';
import { expectNoSideScroll, firstVisit, PAGE_BUDGET_KB, phone } from '../support/mobile.ts';
import { image, inYears, openDossier, sendPassport } from '../support/verification.ts';

async function becomeVerifiedOwner(page: Page, adminPage: Page, person: Person) {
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

async function createListing(page: Page, plate: string) {
  await page
    .getByRole('navigation', { name: 'Espace compte' })
    .getByRole('link', { name: 'Mes véhicules' })
    .click();
  await page.getByRole('link', { name: 'Ajouter un véhicule' }).click();
  const fill = (name: string, value: string) =>
    page.getByRole('textbox', { name, exact: true }).fill(value);
  await fill('Marque', 'Toyota');
  await fill('Modèle', 'RAV4');
  await fill('Année', '2019');
  await fill('Couleur', 'Gris');
  await fill('Immatriculation', plate);
  await fill('Quartier', 'Fidjrossè');
  await fill('Prix par jour (FCFA)', '25 000');
  await fill('Réduction à la semaine (%)', '10');
  await expect(page.getByRole('group', { name: 'Aperçu du prix pour le locataire' })).toContainText(
    /157\s500 FCFA/,
  );
  await page.getByRole('button', { name: 'Créer le brouillon' }).click();
  await expect(page.getByRole('heading', { name: 'Toyota RAV4 (2019)', level: 1 })).toBeVisible();
}

async function addRequiredPhotos(page: Page) {
  const photos = page.getByRole('region', { name: 'Photos' });
  for (const [index, name] of ['avant', 'arriere', 'cote', 'interieur'].entries()) {
    await photos.getByLabel(/^Ajouter une photo/).setInputFiles(image(`${name}.png`));
    await expect(photos.getByRole('img')).toHaveCount(index + 1);
  }
  await expect(photos.getByRole('img', { name: 'Avant (photo principale)' })).toBeVisible();
}

async function sendDocuments(page: Page) {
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

test('une annonce créée par un propriétaire vérifié, publiée après l’examen de ses documents', async ({
  browser,
  playwright,
}) => {
  // Parcours complet (identité, annonce, photos, documents, deux examens) : plus long qu'un test ordinaire.
  test.setTimeout(180_000);
  const koffi = newPerson('Koffi');
  const admin = newPerson('Admin');
  const plate = `AB ${String(Date.now()).slice(-4)} RB`;
  const page = await newVisitorPage(browser);
  const adminPage = await newVisitorPage(browser);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);
  await signUpAndConfirm(page, koffi);
  await becomeVerifiedOwner(page, adminPage, koffi);

  await createListing(page, plate);
  await expect(page.getByText(/^Brouillon : ajoutez les photos/)).toBeVisible();
  await addRequiredPhotos(page);
  await sendDocuments(page);
  const listingUrl = page.url().replace(/#.*$/, '');

  await openDossier(adminPage, `${koffi.firstName} ${koffi.lastName}`, 'Véhicule');
  await expect(adminPage.getByText(plate)).toBeVisible();
  await expect(adminPage.getByText('Toyota RAV4 (2019)')).toBeVisible();
  await adminPage.getByRole('button', { name: 'Valider le dossier' }).click();
  await expect(adminPage.getByText('Aucun dossier à examiner.')).toBeVisible();

  await page.goto('/compte/notifications');
  await expect(page.getByRole('heading', { name: 'Non lue : Annonce publiée' })).toBeVisible();
  await page.goto(listingUrl);
  await expect(page.getByText(/^Publiée : l’annonce est visible/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Documents du véhicule' })).toContainText(
    'Assurance',
  );

  const photoUrl = await page
    .getByRole('region', { name: 'Photos' })
    .getByRole('img', { name: 'Avant (photo principale)' })
    .getAttribute('src');
  expect(photoUrl).toMatch(/^\/api\/v1\/vehicle-photos\//);
  const visitor = await playwright.request.newContext({ baseURL: page.url() });
  const response = await visitor.get(photoUrl!);
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  await visitor.dispose();

  // Un visiteur sans compte, sur téléphone, trouve l'annonce dans la recherche et calcule le prix de ses dates.
  const guest = await newVisitorPage(browser, phone);
  await guest.goto('/');
  await expectNoSideScroll(guest);
  await guest
    .getByRole('search', { name: 'Rechercher un véhicule' })
    .getByLabel('Ville')
    .selectOption('cotonou');
  await guest.getByRole('button', { name: 'Rechercher' }).first().click();
  await expect(guest).toHaveURL(/\/recherche\?ville=cotonou/);
  const searchUrl = guest.url();
  const card = guest.getByRole('link', { name: /Toyota RAV4/ });
  await expect(card).toContainText(
    `Identité vérifiée · ${koffi.firstName} ${koffi.lastName.charAt(0)}.`,
  );
  await expectNoSideScroll(guest);
  await card.click();
  await expect(guest.getByRole('heading', { name: 'Toyota RAV4 2019', level: 1 })).toBeVisible();
  await expect(guest.getByText(plate)).toHaveCount(0);

  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 3);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const box = guest.getByRole('complementary', { name: 'Prix et réservation' });
  await box.getByLabel('Début').fill(start.toISOString().slice(0, 10));
  await box.getByLabel('Fin').fill(end.toISOString().slice(0, 10));
  await box.getByRole('button', { name: 'Calculer le prix' }).click();
  await expect(box.getByText('Prix de la location')).toBeVisible();
  await expect(box).toContainText(/157\s500 FCFA/);
  await expect(box.getByRole('link', { name: 'Demander à réserver' })).toHaveAttribute(
    'href',
    new RegExp(
      `^/compte/reserver/[0-9a-f-]{36}\\?debut=${start.toISOString().slice(0, 10)}&fin=${end.toISOString().slice(0, 10)}$`,
    ),
  );
  await expectNoSideScroll(guest);

  // Listes en miniatures seulement ; la fiche charge une seule photo en grand format.
  for (const [url, fullPhotos] of [
    ['/', 0],
    [searchUrl, 0],
    [guest.url(), 1],
  ] as const) {
    const visit = await firstVisit(browser, url);
    expect(visit.pageKb, `poids de ${url}`).toBeLessThan(PAGE_BUDGET_KB);
    expect(visit.thumbnails, `miniatures de ${url}`).toBeGreaterThan(0);
    expect(visit.fullPhotos, `photos en grand format de ${url}`).toBe(fullPhotos);
  }
});

test('un locataire sans rôle propriétaire est invité à le devenir avant d’ajouter un véhicule', async ({
  page,
}) => {
  await signUpAndConfirm(page, newPerson('Brice'));
  const nav = page.getByRole('navigation', { name: 'Espace compte' });
  await expect(nav.getByRole('link', { name: 'Mes véhicules' })).toHaveCount(0);
  await page.goto('/compte/vehicules/nouveau');
  await expect(page.getByRole('link', { name: 'votre profil' })).toHaveAttribute(
    'href',
    '/compte/profil#proprietaire',
  );
});
