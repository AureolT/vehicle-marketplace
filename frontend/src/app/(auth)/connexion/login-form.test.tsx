import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { LoginForm } from './login-form';

const push = vi.fn();
let search = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => search,
}));

function fillAndSubmit(identifier: string, password: string) {
  fireEvent.change(screen.getByLabelText(/E-mail ou téléphone/), {
    target: { value: identifier },
  });
  fireEvent.change(screen.getByLabelText(/Mot de passe/), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
}

describe('Formulaire de connexion', () => {
  beforeEach(() => {
    push.mockReset();
    search = new URLSearchParams();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('envoie l’identifiant et le mot de passe, puis redirige vers le compte', async () => {
    const { calls } = mockApi({ 'POST /api/v1/auth/login': { status: 200, body: {} } });
    render(<LoginForm />);
    fillAndSubmit('aicha@example.com', 'MonVoyage2026!');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/compte'));
    expect(calls[0]?.body).toEqual({
      identifier: 'aicha@example.com',
      password: 'MonVoyage2026!',
    });
  });

  it('revient sur la page demandée, mais jamais vers un autre site', async () => {
    mockApi({ 'POST /api/v1/auth/login': { status: 200, body: {} } });
    search = new URLSearchParams('suite=//pirate.example');
    render(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'MonVoyage2026!');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/compte'));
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
    render(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'Mauvais!');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Identifiant ou mot de passe incorrect.',
    );
    expect(push).not.toHaveBeenCalled();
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
    render(<LoginForm />);
    fillAndSubmit('123', 'x');
    await waitFor(() =>
      expect(screen.getByLabelText(/E-mail ou téléphone/)).toHaveAccessibleDescription(
        /Numéro de mobile invalide/,
      ),
    );
  });

  it('ne considère jamais une coupure réseau comme une connexion réussie', async () => {
    mockApi({ 'POST /api/v1/auth/login': 'network-error' });
    render(<LoginForm />);
    fillAndSubmit('01 97 00 00 00', 'MonVoyage2026!');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Connexion impossible/);
    expect(push).not.toHaveBeenCalled();
  });

  it('explique un échec du retour de Google', () => {
    search = new URLSearchParams('erreur=compte-suspendu');
    render(<LoginForm />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ce compte est suspendu');
  });

  it('invite à se connecter avec son mot de passe quand l’adresse Google a déjà un compte', () => {
    search = new URLSearchParams('erreur=email-existant');
    render(<LoginForm />);
    expect(screen.getByRole('alert')).toHaveTextContent('Connectez-vous avec votre mot de passe');
  });

  it('propose la connexion avec Google', () => {
    render(<LoginForm />);
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google',
    );
  });
});
