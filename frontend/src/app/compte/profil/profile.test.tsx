import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithUser, testUser } from '@/test/render-with-user';
import ProfilePage from './page';

describe('Page profil', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('enregistre le prénom et le nom', async () => {
    const { calls } = await renderWithUser(<ProfilePage />, {
      replies: {
        'PATCH /api/v1/users/me': { status: 200, body: { ...testUser, firstName: 'Aïchatou' } },
      },
    });
    fireEvent.change(screen.getByLabelText(/^Prénom/), { target: { value: 'Aïchatou' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Profil enregistré.')).toBeInTheDocument();
    expect(calls.at(-1)?.body).toEqual({ firstName: 'Aïchatou', lastName: 'Dossou' });
  });

  it('change d’adresse e-mail après confirmation par un code', async () => {
    const { calls } = await renderWithUser(<ProfilePage />, {
      replies: {
        'POST /api/v1/users/me/email/request-code': { status: 202, body: { message: 'ok' } },
        'POST /api/v1/users/me/email': {
          status: 200,
          body: { ...testUser, email: 'nouvelle@example.com', emailVerified: true },
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Changer d’adresse' }));
    fireEvent.change(screen.getByLabelText(/Nouvelle adresse e-mail/), {
      target: { value: 'Nouvelle@Example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    fireEvent.change(await screen.findByLabelText(/Code reçu par e-mail/), {
      target: { value: '482915' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la nouvelle adresse' }));

    expect(await screen.findByText('nouvelle@example.com')).toBeVisible();
    expect(calls.at(-1)?.body).toEqual({ email: 'nouvelle@example.com', code: '482915' });
  });

  it('fait ajouter un numéro avant de devenir propriétaire', async () => {
    await renderWithUser(<ProfilePage />, { user: { phone: null, phoneVerified: false } });
    const card = (
      await screen.findByRole('heading', { name: 'Mettre mon véhicule en location' })
    ).closest('section') as HTMLElement;
    expect(card).toHaveTextContent('vérifiez d’abord votre numéro');
    expect(screen.queryByRole('button', { name: 'Devenir propriétaire' })).toBeNull();
  });

  it('exige le mot de passe actuel pour en changer', async () => {
    const { calls } = await renderWithUser(<ProfilePage />, {
      replies: {
        'POST /api/v1/users/me/password': [
          {
            status: 400,
            body: {
              statusCode: 400,
              error: 'Bad Request',
              message: 'Mot de passe actuel incorrect.',
            },
          },
          { status: 204 },
        ],
      },
    });
    fireEvent.change(screen.getByLabelText(/Mot de passe actuel/), { target: { value: 'Faux!' } });
    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), {
      target: { value: 'NouveauSecret2027' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mot de passe actuel incorrect.');

    fireEvent.change(screen.getByLabelText(/Mot de passe actuel/), {
      target: { value: 'MonVoyage2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), {
      target: { value: 'NouveauSecret2027' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect(await screen.findByText('Mot de passe enregistré.')).toBeInTheDocument();
    expect(calls.at(-1)?.body).toEqual({
      currentPassword: 'MonVoyage2026!',
      newPassword: 'NouveauSecret2027',
    });
  });

  it('permet à un compte Google de définir un mot de passe sans en donner un actuel', async () => {
    const { calls } = await renderWithUser(<ProfilePage />, {
      user: { hasPassword: false },
      replies: { 'POST /api/v1/users/me/password': { status: 204 } },
    });
    expect(screen.queryByLabelText(/Mot de passe actuel/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Nouveau mot de passe/), {
      target: { value: 'NouveauSecret2027' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Définir le mot de passe' }));
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ newPassword: 'NouveauSecret2027' }));
    expect(await screen.findByRole('button', { name: 'Changer le mot de passe' })).toBeVisible();
  });

  it('fait devenir propriétaire', async () => {
    await renderWithUser(<ProfilePage />, {
      replies: {
        'POST /api/v1/users/me/roles/owner': {
          status: 200,
          body: { ...testUser, roles: ['OWNER', 'RENTER'] },
        },
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Devenir propriétaire' }));
    expect(await screen.findByText('Vous êtes propriétaire.')).toBeInTheDocument();
  });
});
