import type { Page } from '@playwright/test';
import { completedRental, grantAdmin } from '../support/database.ts';
import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import { newPerson, signUpAndConfirm } from '../support/journeys.ts';
import { publishListing } from '../support/listings.ts';
import { expectNoSideScroll, phone } from '../support/mobile.ts';
import { waitForMessage } from '../support/outbox.ts';

// Phase 8 : avis croisés publiés à l'aveugle après une location, fiche de l'annonce et profil public
// du loueur, signalement, choix des e-mails et désinscription par le lien d'un e-mail.

async function rate(page: Page, ratings: Record<string, number>, comment: string) {
  for (const [group, stars] of Object.entries(ratings)) {
    await page
      .getByRole('group', { name: group })
      .getByRole('radio', { name: `${stars} étoile${stars > 1 ? 's' : ''}` })
      .check({ force: true });
  }
  await page.getByLabel('Votre commentaire (facultatif)').fill(comment);
  await page.getByRole('button', { name: 'Envoyer mon avis' }).click();
}

test('avis croisés, profil public, signalement et désinscription', async ({ browser }) => {
  test.setTimeout(300_000);
  const admin = newPerson('Admin');
  const koffi = newPerson('Koffi');
  const aicha = newPerson('Aïcha');
  const adminPage = await newVisitorPage(browser);
  const ownerPage = await newVisitorPage(browser, phone);
  const renterPage = await newVisitorPage(browser, phone);
  const visitorPage = await newVisitorPage(browser, phone);

  await signUpAndConfirm(adminPage, admin);
  await grantAdmin(admin.email);
  await signUpAndConfirm(ownerPage, koffi);
  await signUpAndConfirm(renterPage, aicha);
  const vehicleId = await publishListing(
    ownerPage,
    adminPage,
    koffi,
    `AV ${String(Date.now()).slice(-4)} RB`,
    // Modèle propre à ce parcours : l'annonce du parcours « vehicle » reste seule dans sa recherche.
    'Hilux',
  );
  const bookingId = await completedRental(vehicleId, aicha.email, koffi.email);

  // La locataire écrit la première : son avis attend celui du loueur.
  await renterPage.goto(`/compte/reservations/${bookingId}`);
  await renterPage.getByRole('link', { name: 'Laisser un avis' }).click();
  await expect(
    renterPage.getByRole('heading', { name: 'Comment s’est passée votre location ?' }),
  ).toBeVisible();
  await expectNoSideScroll(renterPage);
  await renterPage
    .getByLabel('Votre commentaire (facultatif)')
    .fill('Appelez-moi au 01 97 55 00 00');
  await rate(
    renterPage,
    { 'Note générale': 5, 'État du véhicule': 5, 'Ponctualité de la remise': 4, Communication: 5 },
    'Appelez-moi au 01 97 55 00 00',
  );
  await expect(
    renterPage.getByText('Retirez les coordonnées et les liens : les échanges passent par Dohoun.'),
  ).toBeVisible();
  await renterPage
    .getByLabel('Votre commentaire (facultatif)')
    .fill('Véhicule propre, remise à l’heure, très bon contact.');
  await renterPage.getByRole('button', { name: 'Envoyer mon avis' }).click();
  await expect(renterPage).toHaveURL(new RegExp(`/compte/reservations/${bookingId}$`));
  await expect(renterPage.getByText(/^Votre avis est envoyé\./)).toBeVisible();

  // Avant l'avis du loueur, rien n'est public.
  await visitorPage.goto(`/vehicules/${vehicleId}`);
  await expect(visitorPage.getByText(/Pas encore d’avis sur ce véhicule/)).toBeVisible();

  // Le loueur écrit le second : les deux avis sont publiés ensemble.
  await ownerPage.goto(`/compte/demandes/${bookingId}`);
  await ownerPage.getByRole('link', { name: 'Laisser un avis' }).click();
  await expect(
    ownerPage.getByRole('heading', { name: 'Comment s’est passée la location avec Aïcha D. ?' }),
  ).toBeVisible();
  await rate(
    ownerPage,
    {
      'Note générale': 4,
      'Soin du véhicule': 4,
      'Ponctualité (remise et retour)': 5,
      Communication: 4,
    },
    'Locataire soigneuse, véhicule rendu propre.',
  );
  await expect(ownerPage.getByRole('heading', { name: 'Avis de Aïcha D.' })).toBeVisible();
  await expect(
    ownerPage.getByText('Véhicule propre, remise à l’heure, très bon contact.'),
  ).toBeVisible();

  await renterPage.reload();
  await expect(renterPage.getByRole('heading', { name: 'Avis de Koffi D.' })).toBeVisible();
  await expect(renterPage.getByText('Locataire soigneuse, véhicule rendu propre.')).toBeVisible();

  // Fiche de l'annonce et profil public, sans coordonnées.
  await visitorPage.reload();
  const reviews = visitorPage.locator('#avis');
  await expect(
    reviews.getByText('Véhicule propre, remise à l’heure, très bon contact.'),
  ).toBeVisible();
  await expect(reviews.getByText('Nouveau · 1 avis')).toBeVisible();
  await visitorPage.getByRole('link', { name: 'Koffi D.' }).click();
  await expect(visitorPage).toHaveURL(/\/proprietaires\/[0-9a-f-]{36}$/);
  await expect(visitorPage.getByRole('heading', { name: 'Koffi D.', level: 1 })).toBeVisible();
  await expect(visitorPage.getByText('Identité vérifiée').first()).toBeVisible();
  await expect(visitorPage.getByText('Aïcha D. ·', { exact: false }).first()).toBeVisible();
  await expectNoSideScroll(visitorPage);
  const profile = await visitorPage.content();
  expect(profile).not.toContain(koffi.email);
  expect(profile).not.toContain(koffi.nationalPhone);
  const profileUrl = visitorPage.url();

  // Signalement par la personne notée : l'avis reste en ligne.
  await ownerPage.goto(profileUrl);
  await ownerPage.getByRole('button', { name: 'Signaler' }).click();
  await ownerPage
    .getByLabel('Motif')
    .selectOption({ label: 'Hors sujet (ne parle pas de la location)' });
  await ownerPage
    .getByRole('form', { name: 'Signaler cet avis' })
    .getByRole('button', { name: 'Signaler' })
    .click();
  await expect(ownerPage.getByText('Vous avez signalé cet avis.')).toBeVisible();
  await ownerPage.reload();
  await expect(ownerPage.getByText('Vous avez signalé cet avis.')).toBeVisible();

  // Un visiteur qui veut signaler est envoyé à la connexion.
  await visitorPage.getByRole('button', { name: 'Signaler' }).click();
  await expect(visitorPage).toHaveURL(/\/connexion\?suite=/);

  // Avis reçus et écrits dans le compte.
  await renterPage.goto('/compte/avis');
  await expect(renterPage.getByText('Locataire soigneuse, véhicule rendu propre.')).toBeVisible();
  await renterPage.getByRole('link', { name: 'Écrits' }).click();
  await expect(
    renterPage.getByText('Véhicule propre, remise à l’heure, très bon contact.'),
  ).toBeVisible();

  // E-mail « avis publiés » mis en forme, avec un lien de désinscription qui marche sans connexion.
  const published = await waitForMessage(aicha.email, /desinscription\?jeton=/);
  expect(published.html).toContain('Ouvrir sur Dohoun');
  const unsubscribe = published.text.match(/https?:\/\/\S+\/desinscription\?jeton=\S+/)![0];
  await visitorPage.goto(unsubscribe);
  await expect(
    visitorPage.getByText(/C’est fait : vous ne recevrez plus les e-mails « Avis »/),
  ).toBeVisible();

  await renterPage.goto('/compte/notifications');
  await renterPage.getByRole('link', { name: 'Choix des e-mails' }).click();
  await expect(renterPage.getByRole('checkbox', { name: /Avis/ })).not.toBeChecked();
  await renterPage.getByRole('checkbox', { name: /Rappels/ }).uncheck();
  await expect(
    renterPage.getByText('Vous ne recevrez plus les e-mails « Rappels ».'),
  ).toBeVisible();
  await expect(renterPage.getByText('Paiements', { exact: true })).toBeVisible();

  // L'opératrice traite le signalement : l'avis est masqué, son autrice le voit encore.
  await adminPage.goto('/compte/administration/avis');
  const reported = adminPage
    .getByRole('region')
    .filter({ hasText: 'Véhicule propre, remise à l’heure, très bon contact.' });
  await expect(reported.getByText('Hors sujet', { exact: false })).toBeVisible();
  await reported.getByLabel(/Masquer l’avis/).check();
  await reported.getByRole('button', { name: 'Appliquer' }).click();
  await expect(adminPage.getByText('Avis masqué.')).toBeVisible();
  await renterPage.goto('/compte/avis?onglet=ecrits');
  await expect(renterPage.getByText('Masqué par la modération')).toBeVisible();
  await visitorPage.goto(`/vehicules/${vehicleId}`);
  await expect(visitorPage.getByText(/Pas encore d’avis sur ce véhicule/)).toBeVisible();
});
