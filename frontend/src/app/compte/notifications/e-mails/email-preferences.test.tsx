import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Unsubscribe } from '@/app/(public)/desinscription/unsubscribe';
import { mockApi } from '@/test/api-mock';
import { navigation } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { renderWithUser } from '@/test/render-with-user';
import { EmailPreferences } from './email-preferences';

const families = (reminders = true) => ({
  families: [
    {
      family: 'ACCOUNT',
      label: 'Compte et sécurité',
      description: 'Vérifications',
      optional: false,
      enabled: true,
    },
    {
      family: 'BOOKINGS',
      label: 'Réservations',
      description: 'Demandes',
      optional: false,
      enabled: true,
    },
    {
      family: 'PAYMENTS',
      label: 'Paiements',
      description: 'Versements',
      optional: false,
      enabled: true,
    },
    {
      family: 'INSPECTIONS',
      label: 'États des lieux',
      description: 'Départ, retour',
      optional: false,
      enabled: true,
    },
    {
      family: 'REMINDERS',
      label: 'Rappels',
      description: 'Réponse, paiement, départ',
      optional: true,
      enabled: reminders,
    },
    {
      family: 'REVIEWS',
      label: 'Avis',
      description: 'Invitations et avis publiés',
      optional: true,
      enabled: true,
    },
  ],
});

describe('Choix des e-mails', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('coupe les rappels et montre les familles toujours envoyées', async () => {
    const api = await renderWithUser(<EmailPreferences />, {
      replies: {
        'GET /api/v1/users/me/email-preferences': { status: 200, body: families() },
        'PUT /api/v1/users/me/email-preferences/REMINDERS': { status: 200, body: families(false) },
      },
    });
    const reminders = await screen.findByRole('checkbox', { name: /Rappels/ });
    expect(reminders).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Avis/ })).toBeChecked();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByText('Paiements')).toBeVisible();

    fireEvent.click(reminders);
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /Rappels/ })).not.toBeChecked(),
    );
    expect(api.calls.find((call) => call.method === 'PUT')?.body).toEqual({ enabled: false });
    expect(await screen.findByText('Vous ne recevrez plus les e-mails « Rappels ».')).toBeVisible();
  });
});

describe('Désinscription par le lien d’un e-mail', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('coupe la famille en ouvrant la page, et permet de la rétablir', async () => {
    navigation.search = new URLSearchParams('jeton=abc.REMINDERS.sig');
    const api = mockApi({
      'POST /api/v1/email-preferences/unsubscribe': [
        { status: 200, body: { family: 'REMINDERS', label: 'Rappels', enabled: false } },
        { status: 200, body: { family: 'REMINDERS', label: 'Rappels', enabled: true } },
      ],
    });
    renderWithToasts(<Unsubscribe />);
    expect(
      await screen.findByText(/C’est fait : vous ne recevrez plus les e-mails « Rappels »/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Les recevoir de nouveau' }));
    expect(
      await screen.findByText('Vous recevez de nouveau les e-mails « Rappels ».'),
    ).toBeVisible();
    expect(api.calls.map((call) => call.body)).toEqual([
      { token: 'abc.REMINDERS.sig', enabled: false },
      { token: 'abc.REMINDERS.sig', enabled: true },
    ]);
  });

  it('refuse un lien invalide', async () => {
    navigation.search = new URLSearchParams('jeton=modifie');
    mockApi({
      'POST /api/v1/email-preferences/unsubscribe': {
        status: 400,
        body: { statusCode: 400, error: 'Bad Request', message: 'Lien invalide.' },
      },
    });
    renderWithToasts(<Unsubscribe />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Lien invalide\./);
  });

  it('refuse une page ouverte sans jeton, sans appeler l’API', () => {
    const api = mockApi({});
    renderWithToasts(<Unsubscribe />);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Lien invalide\./);
    expect(api.calls).toHaveLength(0);
  });
});
