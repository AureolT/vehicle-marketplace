import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { SignupForm } from './signup-form';

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillAndSubmit() {
  fill(/^Prénom/, 'Aïcha');
  fill(/^Nom/, 'Dossou');
  fill(/^E-mail/, 'aicha@example.com');
  fill(/Numéro de téléphone/, '01 97 00 00 00');
  fill(/Mot de passe/, 'MonVoyage2026!');
  fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));
}

describe('Formulaire d’inscription', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envoie toutes les informations en une fois, sans code SMS, puis ouvre le compte', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/signup': { status: 201, body: { firstName: 'Aïcha' } },
    });
    renderWithToasts(<SignupForm />);
    expect(screen.queryByLabelText(/Code reçu par SMS/)).toBeNull();
    fillAndSubmit();

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte'));
    expect(screen.getByText('Bienvenue sur Dohoun, Aïcha ! Votre compte est créé.')).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual({
      firstName: 'Aïcha',
      lastName: 'Dossou',
      email: 'aicha@example.com',
      phone: '01 97 00 00 00',
      password: 'MonVoyage2026!',
    });
  });

  it('affiche chaque erreur sous le champ concerné', async () => {
    mockApi({
      'POST /api/v1/auth/signup': {
        status: 400,
        body: {
          statusCode: 400,
          error: 'Bad Request',
          message: ['phone: numéro de mobile invalide', 'email: adresse e-mail invalide'],
        },
      },
    });
    renderWithToasts(<SignupForm />);
    fillAndSubmit();
    await waitFor(() =>
      expect(screen.getByLabelText(/Numéro de téléphone/)).toHaveAccessibleDescription(
        /Numéro de mobile invalide/,
      ),
    );
    expect(screen.getByLabelText(/^E-mail/)).toHaveAccessibleDescription(/Adresse e-mail invalide/);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('signale un numéro ou une adresse déjà utilisés', async () => {
    mockApi({
      'POST /api/v1/auth/signup': {
        status: 409,
        body: {
          statusCode: 409,
          error: 'Conflict',
          message: 'Cette adresse e-mail est déjà utilisée.',
        },
      },
    });
    renderWithToasts(<SignupForm />);
    fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cette adresse e-mail est déjà utilisée.',
    );
  });

  it('permet d’afficher le mot de passe saisi', () => {
    renderWithToasts(<SignupForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }));
    expect(screen.getByLabelText(/Mot de passe/)).toHaveAttribute('type', 'text');
  });

  it('propose aussi l’inscription avec Google', () => {
    renderWithToasts(<SignupForm />);
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google',
    );
  });
});
