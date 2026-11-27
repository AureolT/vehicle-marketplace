import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { LoginForm } from './login-form';

function fillAndSubmit(identifier: string, password: string) {
  fireEvent.change(screen.getByLabelText(/E-mail ou téléphone/), {
    target: { value: identifier },
  });
  fireEvent.change(screen.getByLabelText(/Mot de passe/), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
}

describe('Formulaire de connexion', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('envoie l’identifiant et le mot de passe, puis redirige vers le compte', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/login': { status: 200, body: { firstName: 'Aïcha' } },
    });
    renderWithToasts(<LoginForm />);
    fillAndSubmit('aicha@example.com', 'MonVoyage2026!');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte'));
    expect(screen.getByText('Bon retour, Aïcha !')).toBeVisible();
    expect(calls[0]?.body).toEqual({
      identifier: 'aicha@example.com',
      password: 'MonVoyage2026!',
    });
  });

  it('revient sur la page demandée, mais jamais vers un autre site', async () => {
    mockApi({ 'POST /api/v1/auth/login': { status: 200, body: { firstName: 'Aïcha' } } });
    navigation.search = new URLSearchParams('suite=//pirate.example');
    renderWithToasts(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'MonVoyage2026!');
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte'));
  });

  it('affiche le message de l’API en cas d’identifiants incorrects', async () => {
    mockApi({
      'POST /api/v1/auth/login': {
        status: 401,
        body: {
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Identifiant ou mot de passe incorrect.',
        },
      },
    });
    renderWithToasts(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'Mauvais!');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Identifiant ou mot de passe incorrect.',
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it('affiche l’erreur sous le champ concerné', async () => {
    mockApi({
      'POST /api/v1/auth/login': {
        status: 400,
        body: {
          statusCode: 400,
          error: 'Bad Request',
          message: ['identifier: numéro de mobile invalide'],
        },
      },
    });
    renderWithToasts(<LoginForm />);
    fillAndSubmit('123', 'x');
    await waitFor(() =>
      expect(screen.getByLabelText(/E-mail ou téléphone/)).toHaveAccessibleDescription(
        /Numéro de mobile invalide/,
      ),
    );
  });

  it('fait confirmer l’adresse e-mail quand elle ne l’est pas encore, puis connecte', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/login': {
        status: 403,
        body: {
          statusCode: 403,
          error: 'Forbidden',
          message: 'Confirmez votre adresse e-mail : un code vient de vous être envoyé.',
          code: 'EMAIL_NOT_VERIFIED',
        },
      },
      'POST /api/v1/auth/email/verify': { status: 200, body: { firstName: 'Aïcha' } },
    });
    renderWithToasts(<LoginForm />);
    fillAndSubmit('aicha@example.com', 'MonVoyage2026!');
    fireEvent.change(await screen.findByLabelText(/Code reçu par e-mail/), {
      target: { value: '482915' },
    });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer mon adresse' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte'));
    expect(calls.at(-1)?.body).toEqual({ identifier: 'aicha@example.com', code: '482915' });
    expect(screen.getByText('Adresse confirmée. Bon retour, Aïcha !')).toBeVisible();
  });

  it('ne considère jamais une coupure réseau comme une connexion réussie', async () => {
    mockApi({ 'POST /api/v1/auth/login': 'network-error' });
    renderWithToasts(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'MonVoyage2026!');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Connexion impossible/);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('explique un échec du retour de Google', () => {
    navigation.search = new URLSearchParams('erreur=compte-suspendu');
    renderWithToasts(<LoginForm />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ce compte est suspendu');
  });

  it('invite à se connecter avec son mot de passe quand l’adresse Google a déjà un compte', () => {
    navigation.search = new URLSearchParams('erreur=email-existant');
    renderWithToasts(<LoginForm />);
    expect(screen.getByRole('alert')).toHaveTextContent('Connectez-vous avec votre mot de passe');
  });

  it('transmet à Google la page où revenir', () => {
    navigation.search = new URLSearchParams('suite=/compte/agences');
    renderWithToasts(<LoginForm />);
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google?suite=%2Fcompte%2Fagences',
    );
  });

  it('propose la connexion avec Google', () => {
    renderWithToasts(<LoginForm />);
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google',
    );
  });
});
