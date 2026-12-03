import { completedRental, grantAdmin } from '../support/database.ts';
import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { newPerson, signUpAndConfirm } from '../support/journeys.ts';
import { publishListing } from '../support/listings.ts';
import { expectNoSideScroll, phone } from '../support/mobile.ts';
import { image } from '../support/verification.ts';

// Phase 9 : litige ouvert par la locataire après la location, réponse du loueur, décision de
// l'opératrice après le calcul des montants, puis l'administration (tableau de bord, comptes,
// annonces, argent, villes, réglages et journal d'audit).

test('litige tranché par l’opératrice et outils de l’administration', async ({ browser }) => {
  test.setTimeout(300_000);
  const admin = newPerson('Admin');
  const koffi = newPerson('Koffi');
  const aicha = newPerson('Aïcha');
  const adminPage = await newVisitorPage(browser);
  const ownerPage = await newVisitorPage(browser, phone);
  const renterPage = await newVisitorPage(browser, phone);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);
  await signUpAndConfirm(ownerPage, koffi);
  await signUpAndConfirm(renterPage, aicha);
  const vehicleId = await publishListing(
    ownerPage,
    adminPage,
    koffi,
    `LT ${String(Date.now()).slice(-4)} RB`,
    // Modèle propre à ce parcours.
    'Prado',
  );
  const bookingId = await completedRental(vehicleId, aicha.email, koffi.email);

  // La locataire signale un problème depuis la réservation, avec une photo.
  await renterPage.goto(`/compte/reservations/${bookingId}`);
  await renterPage.getByRole('link', { name: 'Signaler un problème' }).click();
  await expect(renterPage.getByRole('heading', { name: 'Signaler un problème' })).toBeVisible();
  await expectNoSideScroll(renterPage);
  await renterPage.getByLabel(/Véhicule non conforme ou en panne/).check();
  await renterPage
    .getByLabel('Décrivez la situation')
    .fill('La climatisation est tombée en panne le deuxième jour.');
  await renterPage.getByLabel('Ajouter des photos ou un PDF').setInputFiles(image('clim.png'));
  await expect(renterPage.getByRole('list', { name: 'Pièces jointes' })).toContainText('clim.png');
  await renterPage.getByRole('button', { name: 'Ouvrir le litige' }).click();
  const heading = renterPage.getByRole('heading', { name: /^Litige LIT-/ });
  await expect(heading).toBeVisible();
  const reference = (await heading.textContent())!.replace('Litige ', '').trim();
  await expect(renterPage.getByText('En attente de réponse')).toBeVisible();
  await expect(renterPage.getByRole('link', { name: 'Photo 1' })).toBeVisible();

  // Le loueur répond depuis la demande : le litige passe en analyse.
  await ownerPage.goto(`/compte/demandes/${bookingId}`);
  await expect(ownerPage.getByRole('heading', { name: `Litige ${reference}` })).toBeVisible();
  await expect(ownerPage.getByText(/Répondez avant le/)).toBeVisible();
  await ownerPage.getByRole('link', { name: 'Suivre le litige' }).click();
  await expect(
    ownerPage.getByText('La climatisation est tombée en panne le deuxième jour.'),
  ).toBeVisible();
  await ownerPage
    .getByLabel('Ajouter un message')
    .fill('Elle fonctionnait à la remise des clés, voir l’état des lieux.');
  await ownerPage.getByRole('button', { name: 'Envoyer' }).click();
  await expect(ownerPage.getByText('En cours d’analyse')).toBeVisible();
  await expectNoSideScroll(ownerPage);

  // L'opératrice part du tableau de bord, calcule les montants puis tranche.
  await adminPage.goto('/compte');
  await adminPage
    .getByRole('navigation', { name: 'Espace compte' })
    .getByRole('link', { name: 'Administration' })
    .click();
  await expect(adminPage.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible();
  await adminPage.getByRole('link', { name: /Litiges ouverts/ }).click();
  await adminPage.getByRole('link', { name: new RegExp(reference) }).click();
  await expect(adminPage.getByRole('heading', { name: `Litige ${reference}` })).toBeVisible();
  const thread = adminPage.getByRole('list', { name: 'Échanges' });
  await expect(thread.getByText('(locataire)')).toBeVisible();
  await expect(thread.getByText('(loueur)')).toBeVisible();
  await adminPage.getByLabel('Remboursement au locataire sur le prix (FCFA)').fill('25 000');
  await adminPage.getByRole('button', { name: 'Calculer les montants' }).click();
  const amounts = adminPage.getByRole('group', { name: 'Montants' });
  await expect(amounts).toContainText(/Remboursé au locataire sur le prix\s*25\s000\sFCFA/);
  await adminPage
    .getByLabel('Explication, lue par les deux parties')
    .fill('La panne est survenue pendant la location : un jour est remboursé.');
  await adminPage.getByRole('button', { name: 'Enregistrer la décision' }).click();
  await expect(adminPage.getByRole('heading', { name: 'Décision de Dohoun' })).toBeVisible();

  // Les deux parties lisent la décision.
  await renterPage.reload();
  await expect(renterPage.getByText('Décision rendue')).toBeVisible();
  await expect(renterPage.getByText(/un jour est remboursé/)).toBeVisible();
  await expect(renterPage.getByText('Remboursement sur le prix')).toBeVisible();
  await ownerPage.reload();
  await expect(ownerPage.getByText('Remboursé au locataire sur le prix')).toBeVisible();

  // Journal d'audit filtré par la référence du litige.
  await adminPage.getByRole('link', { name: 'Litige au journal d’audit' }).click();
  await expect(adminPage.getByLabel('Référence')).toHaveValue(reference);
  await expect(adminPage.getByText('dispute.resolved')).toBeVisible();
  await expect(adminPage.getByText('dispute.opened')).toBeVisible();

  // Fiche du loueur, puis suspension de son annonce avec un motif.
  await adminPage
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Comptes' })
    .click();
  await adminPage.getByLabel('Rechercher un compte').fill(koffi.email);
  await adminPage.getByRole('button', { name: 'Rechercher' }).click();
  // D'autres parcours créent aussi des « Koffi Dossou » : on attend les résultats de la recherche.
  await expect(adminPage.getByText(`Résultats pour « ${koffi.email} »`)).toBeVisible();
  await adminPage
    .getByRole('list', { name: 'Comptes' })
    .getByRole('link', { name: koffi.email })
    .click();
  await expect(adminPage.getByRole('heading', { name: 'Koffi Dossou' })).toBeVisible();
  await expect(adminPage.getByRole('link', { name: reference })).toBeVisible();

  await adminPage
    .getByRole('navigation', { name: 'Administration' })
    .getByRole('link', { name: 'Annonces' })
    .click();
  await adminPage.getByLabel('Rechercher une annonce').fill('Prado');
  await adminPage.getByRole('button', { name: 'Rechercher' }).click();
  const listing = adminPage
    .getByRole('list', { name: 'Annonces' })
    .getByRole('listitem')
    .filter({ hasText: koffi.firstName });
  await listing.getByRole('button', { name: 'Suspendre' }).click();
  await adminPage.getByLabel('Motif, montré au loueur').fill('Photos à refaire');
  await adminPage.getByRole('button', { name: 'Suspendre l’annonce' }).click();
  await expect(adminPage.getByText('Annonce suspendue.')).toBeVisible();
  await ownerPage.goto(`/compte/vehicules/${vehicleId}`);
  await expect(ownerPage.getByText(/Photos à refaire/)).toBeVisible();

  // Argent, villes et réglages s'ouvrent ; les réglages ne se modifient pas.
  const adminNav = adminPage.getByRole('navigation', { name: 'Administration' });
  await adminNav.getByRole('link', { name: 'Argent' }).click();
  await expect(adminPage.getByRole('heading', { name: 'Argent', level: 1 })).toBeVisible();
  await adminNav.getByRole('link', { name: 'Villes' }).click();
  await expect(adminPage.getByRole('list', { name: 'Villes' })).toContainText('Cotonou');
  await adminNav.getByRole('link', { name: 'Réglages' }).click();
  await expect(adminPage.getByRole('heading', { name: 'Litiges' })).toBeVisible();
  await expect(adminPage.getByText('DISPUTE_WINDOW_DAYS')).toBeVisible();
});
