import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { SignupForm } from './signup-form';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const codeSent = {
  status: 202,
  body: { message: 'Si ce numéro peut recevoir un code, un SMS vient de lui être envoyé.' },
};

async function requestCode(phone = '01 97 00 00 00') {
  fireEvent.change(screen.getByLabelText(/Numéro de téléphone/), { target: { value: phone } });
  fireEvent.click(screen.getByRole('button', { name: 'Recevoir le code' }));
  await screen.findByLabelText(/Code reçu par SMS/);
}

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('Formulaire d’inscription', () => {
  beforeEach(() => push.mockReset());
  afterEach(() => vi.unstubAllGlobals());

  it('demande le code, puis crée le compte avec les informations saisies', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/signup/request-code': codeSent,
      'POST /api/v1/auth/signup': { status: 201, body: {} },
    });
    render(<SignupForm />);
    await requestCode();
    expect(screen.getByRole('status')).toHaveTextContent('un SMS vient de lui être envoyé');

    fill(/Code reçu par SMS/, '482915');
    fill(/^Prénom/, 'Aïcha');
    fill(/^Nom/, 'Dossou');
    fill(/Mot de passe/, 'MonVoyage2026!');
    fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/compte'));
    expect(calls[1]?.body).toEqual({
      phone: '01 97 00 00 00',
      code: '482915',
      firstName: 'Aïcha',
      lastName: 'Dossou',
      password: 'MonVoyage2026!',
    });
  });

  it('reste sur la première étape si le numéro est refusé', async () => {
    mockApi({
      'POST /api/v1/auth/signup/request-code': {
        status: 400,
        body: {
          statusCode: 400,
          error: 'Bad Request',
          message: ['phone: numéro de mobile invalide'],
        },
      },
    });
    render(<SignupForm />);
    fireEvent.change(screen.getByLabelText(/Numéro de téléphone/), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir le code' }));
    await waitFor(() =>
      expect(screen.getByLabelText(/Numéro de téléphone/)).toHaveAccessibleDescription(
        /Numéro de mobile invalide/,
      ),
    );
    expect(screen.queryByLabelText(/Code reçu par SMS/)).toBeNull();
  });

  it('signale un code invalide sans quitter l’étape', async () => {
    mockApi({
      'POST /api/v1/auth/signup/request-code': codeSent,
      'POST /api/v1/auth/signup': {
        status: 400,
        body: { statusCode: 400, error: 'Bad Request', message: 'Code invalide ou expiré.' },
      },
    });
    render(<SignupForm />);
    await requestCode();
    fill(/Code reçu par SMS/, '000000');
    fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code invalide ou expiré.');
    expect(push).not.toHaveBeenCalled();
  });

  it('permet de corriger le numéro', async () => {
    mockApi({ 'POST /api/v1/auth/signup/request-code': codeSent });
    render(<SignupForm />);
    await requestCode();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le numéro' }));
    expect(screen.getByLabelText(/Numéro de téléphone/)).toBeInTheDocument();
  });
});
