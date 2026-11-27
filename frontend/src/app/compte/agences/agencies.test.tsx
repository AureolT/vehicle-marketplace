import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser, testUser } from '@/test/render-with-user';
import { AgencyDetail } from './[id]/agency-detail';
import { AgenciesOverview } from './agencies-overview';

const confirm = vi.fn(() => true);

const agency = {
  id: '0196a0f8-0000-7000-8000-000000000001',
  name: 'Bénin Auto Location',
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'PENDING_VERIFICATION' as const,
  myRole: 'MANAGER' as const,
  createdAt: '2026-11-26T08:00:00.000Z',
};

const colleague = {
  userId: '0196a0f8-0000-7000-8000-000000000002',
  firstName: 'Koffi',
  lastName: 'Agossou',
  phone: '+2290190000002',
  role: 'STAFF' as const,
  joinedAt: '2026-11-26T09:00:00.000Z',
};

const me = {
  userId: testUser.id,
  firstName: testUser.firstName,
  lastName: testUser.lastName,
  phone: testUser.phone,
  role: 'MANAGER' as const,
  joinedAt: '2026-11-26T08:00:00.000Z',
};

const invitation = {
  id: '0196a0f8-0000-7000-8000-000000000003',
  agency: { id: agency.id, name: agency.name },
  phone: '+2290190000009',
  role: 'STAFF' as const,
  invitedBy: { firstName: 'Mireille', lastName: 'Zinsou' },
  createdAt: '2026-11-26T08:00:00.000Z',
  expiresAt: '2026-12-03T08:00:00.000Z',
};

const detailPath = `/api/v1/agencies/${agency.id}`;

describe('Agences', () => {
  beforeEach(() => {
    navigation.params = { id: agency.id };
    confirm.mockClear();
    Object.defineProperty(window, 'confirm', { value: confirm, configurable: true });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('liste', () => {
    it('affiche mes agences et ajoute celle dont j’accepte l’invitation', async () => {
      await renderWithUser(<AgenciesOverview />, {
        replies: {
          'GET /api/v1/agencies/mine': { status: 200, body: [] },
          'GET /api/v1/agency-invitations': { status: 200, body: [invitation] },
          [`POST /api/v1/agency-invitations/${invitation.id}/accept`]: {
            status: 200,
            body: { ...agency, myRole: 'STAFF' },
          },
        },
      });
      expect(await screen.findByText('Vous ne faites partie d’aucune agence.')).toBeVisible();
      expect(await screen.findByText(/vous invite à rejoindre/)).toHaveTextContent(
        'Mireille Zinsou vous invite à rejoindre Bénin Auto Location comme gestionnaire.',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Accepter' }));
      expect(await screen.findByRole('link', { name: /Bénin Auto Location/ })).toHaveAttribute(
        'href',
        `/compte/agences/${agency.id}`,
      );
      expect(screen.queryByText(/vous invite à rejoindre/)).toBeNull();
      expect(screen.getByText('Vous avez rejoint Bénin Auto Location.')).toBeVisible();
    });

    it('demande de vérifier le numéro avant d’afficher les invitations', async () => {
      const { calls } = await renderWithUser(<AgenciesOverview />, {
        user: { phoneVerified: false },
        replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [] } },
      });
      expect(screen.getByRole('link', { name: 'Vérifiez-le' })).toHaveAttribute('href', '/compte');
      await screen.findByText('Vous ne faites partie d’aucune agence.');
      expect(calls.some((call) => call.path === '/api/v1/agency-invitations')).toBe(false);
    });

    it('crée une agence puis ouvre sa fiche', async () => {
      const { calls } = await renderWithUser(<AgenciesOverview />, {
        replies: {
          'GET /api/v1/agencies/mine': { status: 200, body: [] },
          'GET /api/v1/agency-invitations': { status: 200, body: [] },
          'POST /api/v1/agencies': { status: 201, body: agency },
        },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Créer une agence' }));
      fireEvent.change(screen.getByLabelText(/Nom de l’agence/), {
        target: { value: 'Bénin Auto Location' },
      });
      fireEvent.change(screen.getByLabelText(/^Ville/), { target: { value: 'Cotonou' } });
      fireEvent.change(screen.getByLabelText(/Téléphone de l’agence/), {
        target: { value: '01 21 30 00 00' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Créer l’agence' }));

      await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/compte/agences/${agency.id}`));
      expect(calls.at(-1)?.body).toEqual({
        name: 'Bénin Auto Location',
        city: 'Cotonou',
        phone: '01 21 30 00 00',
      });
    });
  });

  describe('fiche agence', () => {
    const managerReplies = {
      [`GET ${detailPath}`]: { status: 200, body: agency },
      [`GET ${detailPath}/members`]: { status: 200, body: [me, colleague] },
      [`GET ${detailPath}/invitations`]: { status: 200, body: [] },
    };

    it('permet au gérant de changer le rôle d’un membre et de le retirer', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          ...managerReplies,
          [`PATCH ${detailPath}/members/${colleague.userId}`]: {
            status: 200,
            body: { ...colleague, role: 'MANAGER' },
          },
          [`DELETE ${detailPath}/members/${colleague.userId}`]: { status: 204 },
        },
      });
      const role = await screen.findByLabelText('Rôle de Koffi Agossou');
      fireEvent.change(role, { target: { value: 'MANAGER' } });
      await waitFor(() => expect(calls.at(-1)?.body).toEqual({ role: 'MANAGER' }));

      fireEvent.click(screen.getByRole('button', { name: 'Retirer Koffi Agossou' }));
      await waitFor(() => expect(screen.queryByText('Koffi Agossou')).toBeNull());
      expect(confirm).toHaveBeenCalledWith('Retirer Koffi Agossou de l’agence ?');
    });

    it('affiche le refus de retirer le dernier gérant', async () => {
      await renderWithUser(<AgencyDetail />, {
        replies: {
          ...managerReplies,
          [`DELETE ${detailPath}/members/${testUser.id}`]: {
            status: 422,
            body: {
              statusCode: 422,
              error: 'Unprocessable Entity',
              message: 'L’agence doit garder au moins un gérant.',
            },
          },
        },
      });
      fireEvent.click(await screen.findByRole('button', { name: 'Quitter l’agence' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'L’agence doit garder au moins un gérant.',
      );
      expect(router.push).not.toHaveBeenCalled();
    });

    it('invite une personne par SMS', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          ...managerReplies,
          [`POST ${detailPath}/invitations`]: { status: 201, body: invitation },
        },
      });
      const card = (await screen.findByRole('heading', { name: 'Invitations' })).closest(
        'section',
      ) as HTMLElement;
      fireEvent.change(within(card).getByLabelText(/Numéro de téléphone/), {
        target: { value: '01 90 00 00 09' },
      });
      fireEvent.click(within(card).getByRole('button', { name: 'Inviter' }));

      expect(
        await within(card).findByText('Invitation envoyée par SMS au +2290190000009.'),
      ).toBeVisible();
      expect(calls.at(-1)?.body).toEqual({ phone: '01 90 00 00 09', role: 'STAFF' });
      expect(
        within(card).getByRole('button', { name: 'Annuler l’invitation au +2290190000009' }),
      ).toBeVisible();
    });

    it('montre la fiche en lecture seule à un gestionnaire, qui peut quitter l’agence', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          [`GET ${detailPath}`]: { status: 200, body: { ...agency, myRole: 'STAFF' } },
          [`GET ${detailPath}/members`]: {
            status: 200,
            body: [
              { ...me, role: 'STAFF' },
              { ...colleague, role: 'MANAGER' },
            ],
          },
          [`DELETE ${detailPath}/members/${testUser.id}`]: { status: 204 },
        },
      });
      expect(
        await screen.findByText('Seul un gérant peut modifier ces informations.'),
      ).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Invitations' })).toBeNull();
      expect(screen.queryByRole('button', { name: /Retirer/ })).toBeNull();

      fireEvent.click(await screen.findByRole('button', { name: 'Quitter l’agence' }));
      await waitFor(() => expect(router.push).toHaveBeenCalledWith('/compte/agences'));
      expect(calls.some((call) => call.path.endsWith('/invitations'))).toBe(false);
    });

    it('signale une agence introuvable', async () => {
      await renderWithUser(<AgencyDetail />, {
        replies: {
          [`GET ${detailPath}`]: {
            status: 404,
            body: { statusCode: 404, error: 'Not Found', message: 'Agence introuvable.' },
          },
        },
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Cette agence n’existe pas ou vous n’en faites pas partie.',
      );
    });
  });
});
