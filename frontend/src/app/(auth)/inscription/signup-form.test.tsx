import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { SignupForm } from './signup-form';

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillAndSubmit() {
  fill(/^Prénom/, 'Aïcha');
  fill(/^Nom/, 'Dossou');
  fill(/^E-mail/, 'Aicha@Example.com');
  fill(/Mot de passe/, 'MonVoyage2026!');
  fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));
}

const codeSent = {
  status: 202,
  body: { message: 'Un code de confirmation vient d’être envoyé à aicha@example.com.' },
};

describe('Formulaire d’inscription', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ne demande pas de téléphone, puis confirme l’adresse par le code reçu par e-mail', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/signup': codeSent,
      'POST /api/v1/auth/email/verify': { status: 200, body: { firstName: 'Aïcha' } },
    });
    renderWithToasts(<SignupForm />);
    expect(screen.queryByLabelText(/Numéro de téléphone/)).toBeNull();
    fillAndSubmit();

    expect(await screen.findByLabelText(/Code reçu par e-mail/)).toBeVisible();
    expect(screen.getByText(/aicha@example\.com/)).toBeVisible();
    expect(calls[0]?.body).toEqual({
      firstName: 'Aïcha',
      lastName: 'Dossou',
      email: 'Aicha@Example.com',
      password: 'MonVoyage2026!',
    });
    expect(router.push).not.toHaveBeenCalled();

    fill(/Code reçu par e-mail/, '482915');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer mon adresse' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte/bienvenue'));
    expect(calls[1]?.body).toEqual({ identifier: 'aicha@example.com', code: '482915' });
    expect(screen.getByText('Bienvenue sur Dohoun, Aïcha ! Votre compte est créé.')).toBeVisible();
  });

  it('revient directement sur la page d’origine, sans la question du profil', async () => {
    navigation.search = new URLSearchParams('suite=/compte/agences');
    mockApi({
      'POST /api/v1/auth/signup': codeSent,
      'POST /api/v1/auth/email/verify': { status: 200, body: { firstName: 'Awa' } },
    });
    renderWithToasts(<SignupForm />);
    expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google?suite=%2Fcompte%2Fagences',
    );
    fillAndSubmit();
    await screen.findByLabelText(/Code reçu par e-mail/);
    fill(/Code reçu par e-mail/, '482915');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer mon adresse' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte/agences'));
  });

  it('signale un code faux sans ouvrir le compte', async () => {
    mockApi({
      'POST /api/v1/auth/signup': codeSent,
      'POST /api/v1/auth/email/verify': {
        status: 400,
        body: { statusCode: 400, error: 'Bad Request', message: 'Code invalide ou expiré.' },
      },
    });
    renderWithToasts(<SignupForm />);
    fillAndSubmit();
    await screen.findByLabelText(/Code reçu par e-mail/);
    fill(/Code reçu par e-mail/, '000000');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer mon adresse' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code invalide ou expiré.');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('renvoie le code et permet de corriger ses informations', async () => {
    const { calls } = mockApi({
      'POST /api/v1/auth/signup': codeSent,
      'POST /api/v1/auth/email/request-code': { status: 202, body: { message: 'ok' } },
    });
    renderWithToasts(<SignupForm />);
    fillAndSubmit();
    await screen.findByLabelText(/Code reçu par e-mail/);
    fireEvent.click(screen.getByRole('button', { name: 'Renvoyer le code' }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        path: '/api/v1/auth/email/request-code',
        body: { identifier: 'aicha@example.com' },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Modifier mes informations' }));
    expect(screen.getByLabelText(/^Prénom/)).toHaveValue('Aïcha');
  });

  it('affiche chaque erreur sous le champ concerné', async () => {
    mockApi({
      'POST /api/v1/auth/signup': {
        status: 400,
        body: {
          statusCode: 400,
          error: 'Bad Request',
          message: ['email: adresse e-mail invalide', 'password: 8 caractères minimum'],
        },
      },
    });
    renderWithToasts(<SignupForm />);
    fillAndSubmit();
    await waitFor(() =>
      expect(screen.getByLabelText(/^E-mail/)).toHaveAccessibleDescription(
        /Adresse e-mail invalide/,
      ),
    );
    expect(screen.getByLabelText(/Mot de passe/)).toHaveAccessibleDescription(
      /8 caractères minimum/,
    );
  });

  it('signale une adresse déjà utilisée', async () => {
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

  describe('pendant la bêta fermée', () => {
    const beta = { inviteOnly: true, contactEmail: 'beta@dohoun.bj' };

    it('demande le code, repris du lien d’invitation, et le transmet aussi à Google', async () => {
      navigation.search = new URLSearchParams('invitation=DHN-7K4Q-2MXA');
      const { calls } = mockApi({ 'POST /api/v1/auth/signup': codeSent });
      renderWithToasts(<SignupForm beta={beta} />);
      expect(screen.getByLabelText(/Code d’invitation/)).toHaveValue('DHN-7K4Q-2MXA');
      expect(screen.getByRole('link', { name: 'Écrivez-nous' })).toHaveAttribute(
        'href',
        'mailto:beta@dohoun.bj',
      );
      fill(/Code d’invitation/, 'dhn-7k4q-2mxb');
      expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
        'href',
        '/api/v1/auth/google?invitation=dhn-7k4q-2mxb',
      );
      fillAndSubmit();
      await screen.findByLabelText(/Code reçu par e-mail/);
      expect(calls[0]?.body).toMatchObject({ invitationCode: 'dhn-7k4q-2mxb' });
      expect(calls[0]?.body).not.toHaveProperty('invitationPhone');
    });

    it('accepte le numéro invité par une agence à la place du code', async () => {
      const { calls } = mockApi({ 'POST /api/v1/auth/signup': codeSent });
      renderWithToasts(<SignupForm beta={beta} />);
      fireEvent.click(
        screen.getByRole('button', { name: 'Invité par une agence ? Utiliser mon numéro' }),
      );
      expect(screen.queryByLabelText(/Code d’invitation/)).toBeNull();
      fill(/Numéro invité par l’agence/, '0197000000');
      expect(screen.getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute(
        'href',
        '/api/v1/auth/google?invitationPhone=%2B2290197000000',
      );
      fillAndSubmit();
      await screen.findByLabelText(/Code reçu par e-mail/);
      expect(calls[0]?.body).toMatchObject({ invitationPhone: '+2290197000000' });
      expect(calls[0]?.body).not.toHaveProperty('invitationCode');
    });

    it('affiche le refus du code sous le champ', async () => {
      mockApi({
        'POST /api/v1/auth/signup': {
          status: 400,
          body: {
            statusCode: 400,
            error: 'Bad Request',
            message: 'Code d’invitation invalide ou expiré.',
            code: 'INVITATION_INVALID',
          },
        },
      });
      renderWithToasts(<SignupForm beta={beta} />);
      fill(/Code d’invitation/, 'DHN-0000-0000');
      fillAndSubmit();
      expect(await screen.findByText('Code d’invitation invalide ou expiré.')).toBeVisible();
      expect(screen.getByLabelText(/Code d’invitation/)).toHaveAttribute('aria-invalid', 'true');
    });

    it('fait apparaître le champ si l’API demande un code', async () => {
      mockApi({
        'POST /api/v1/auth/signup': {
          status: 400,
          body: {
            statusCode: 400,
            error: 'Bad Request',
            message: 'Un code d’invitation est nécessaire pendant la bêta.',
            code: 'INVITATION_REQUIRED',
          },
        },
      });
      renderWithToasts(<SignupForm />);
      expect(screen.queryByLabelText(/Code d’invitation/)).toBeNull();
      fillAndSubmit();
      expect(await screen.findByLabelText(/Code d’invitation/)).toBeVisible();
      expect(
        screen.getByText('Un code d’invitation est nécessaire pendant la bêta.'),
      ).toBeVisible();
    });
  });
});
