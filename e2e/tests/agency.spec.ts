import { expect, newVisitorPage, test } from '../support/fixtures.ts';
import {
  createSelfManagedAgency,
  newPerson,
  signUpAndConfirm,
  verifyPhone,
} from '../support/journeys.ts';
import { lastMessageTo } from '../support/outbox.ts';

test('le titulaire invite un gérant, qui accepte depuis le lien du SMS', async ({ browser }) => {
  const owner = newPerson('Koffi');
  const manager = newPerson('Awa');

  const ownerPage = await newVisitorPage(browser);
  await signUpAndConfirm(ownerPage, owner);
  await createSelfManagedAgency(ownerPage, owner, 'Porto-Novo Location');

  const invite = ownerPage.locator('section', {
    has: ownerPage.getByRole('heading', { name: 'Inviter un gérant' }),
  });
  await invite
    .getByRole('textbox', { name: 'Numéro de téléphone', exact: true })
    .fill(manager.nationalPhone);
  await invite.getByRole('button', { name: 'Inviter' }).click();
  await expect(invite.getByText(`Invitation envoyée par SMS au ${manager.phone}.`)).toBeVisible();

  const sms = await lastMessageTo(manager.phone);
  expect(sms?.text).toContain('Porto-Novo Location');
  const link = sms?.text.match(/https?:\/\/\S+/)?.[0];
  expect(link).toBe('http://localhost:3100/compte/agences');

  const managerPage = await newVisitorPage(browser);
  await signUpAndConfirm(managerPage, manager);
  await managerPage.goto('/compte/profil#telephone');
  await verifyPhone(managerPage, manager);
  await expect(managerPage.getByText('Numéro vérifié.')).toBeVisible();

  await managerPage.goto('/compte/agences');
  await expect(managerPage.getByText(/vous invite à rejoindre Porto-Novo Location/)).toBeVisible();
  await managerPage.getByRole('button', { name: 'Accepter' }).click();
  await managerPage
    .getByRole('link', { name: /Porto-Novo Location/ })
    .first()
    .click();

  await expect(managerPage.getByText('Vous êtes gérant')).toBeVisible();
  await expect(managerPage.getByRole('button', { name: 'Quitter l’agence' })).toBeVisible();
  await expect(managerPage.getByRole('heading', { name: 'Transférer la titularité' })).toHaveCount(
    0,
  );
  await expect(managerPage.getByRole('heading', { name: 'Inviter un gérant' })).toHaveCount(0);

  await ownerPage.reload();
  const members = ownerPage.locator('section', {
    has: ownerPage.getByRole('heading', { name: 'Membres' }),
  });
  await expect(members.getByText(`${manager.firstName} ${manager.lastName}`)).toBeVisible();
  await ownerPage.close();
  await managerPage.close();
});
