import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser, testUser } from '@/test/render-with-user';
import { AgencyDetail } from './[id]/agency-detail';
import { AgenciesOverview } from './agencies-overview';
import { NewAgency } from './nouvelle/new-agency';

const confirm = vi.fn(() => true);

const agency = {
  id: '0196a0f8-0000-7000-8000-000000000001',
  name: 'Bénin Auto Location',
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'PENDING_VERIFICATION' as const,
  myRoles: ['OWNER', 'MANAGER'] as ('OWNER' | 'MANAGER')[],
  createdAt: '2026-11-26T08:00:00.000Z',
};

const colleague = {
  userId: '0196a0f8-0000-7000-8000-000000000002',
  firstName: 'Awa',
  lastName: 'Agossou',
  phone: '+2290190000002',
  roles: ['MANAGER'] as ('OWNER' | 'MANAGER')[],
  joinedAt: '2026-11-26T09:00:00.000Z',
};

const me = {
  userId: testUser.id,
  firstName: testUser.firstName,
  lastName: testUser.lastName,
  phone: testUser.phone,
  roles: ['OWNER', 'MANAGER'] as ('OWNER' | 'MANAGER')[],
  joinedAt: '2026-11-26T08:00:00.000Z',
};

const invitation = {
  id: '0196a0f8-0000-7000-8000-000000000003',
  agency: { id: agency.id, name: agency.name },
  phone: '+2290190000009',
  role: 'MANAGER' as const,
  invitedBy: { firstName: 'Koffi', lastName: 'Zinsou' },
  createdAt: '2026-11-26T08:00:00.000Z',
  expiresAt: '2026-12-03T08:00:00.000Z',
};

const detailPath = `/api/v1/agencies/${agency.id}`;

const fillAgency = () => {
  fireEvent.change(screen.getByLabelText(/Nom de l’agence/), {
    target: { value: 'Bénin Auto Location' },
  });
  fireEvent.change(screen.getByLabelText(/^Ville/), { target: { value: 'Cotonou' } });
  fireEvent.change(screen.getByLabelText(/Téléphone de l’agence/), {
    target: { value: '01 21 30 00 00' },
  });
};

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
            body: { ...agency, myRoles: ['MANAGER'] },
          },
        },
      });
      expect(await screen.findByText('Vous ne faites partie d’aucune agence.')).toBeVisible();
      expect(await screen.findByText(/vous invite à rejoindre/)).toHaveTextContent(
        'Koffi Zinsou vous invite à rejoindre Bénin Auto Location comme gérant.',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Accepter' }));
      const link = await screen.findByRole('link', { name: /Bénin Auto Location/ });
      expect(link).toHaveAttribute('href', `/compte/agences/${agency.id}`);
      expect(link).toHaveTextContent('Gérant');
      expect(screen.getByText('Vous avez rejoint Bénin Auto Location.')).toBeVisible();
    });

    it('demande de vérifier le numéro avant d’afficher les invitations', async () => {
      const { calls } = await renderWithUser(<AgenciesOverview />, {
        user: { phoneVerified: false },
        replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [] } },
      });
      expect(screen.getByRole('link', { name: 'Vérifiez-le' })).toHaveAttribute(
        'href',
        '/compte/profil#telephone',
      );
      await screen.findByText('Vous ne faites partie d’aucune agence.');
      expect(calls.some((call) => call.path === '/api/v1/agency-invitations')).toBe(false);
    });

    it('fait ajouter et vérifier le numéro avant de créer une agence', async () => {
      const { calls } = await renderWithUser(<NewAgency />, {
        user: { phone: null, phoneVerified: false },
        replies: {
          'POST /api/v1/users/me/phone': { status: 202, body: { message: 'Code envoyé.' } },
          'POST /api/v1/users/me/phone/verify': {
            status: 200,
            body: { ...testUser, phone: '+2290197000000', phoneVerified: true },
          },
        },
      });
      expect(screen.getByRole('heading', { name: 'Vérifiez d’abord votre numéro' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Créer l’agence' })).toBeNull();

      fireEvent.change(screen.getByLabelText(/Numéro de mobile/), {
        target: { value: '01 97 00 00 00' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code par SMS' }));
      fireEvent.change(await screen.findByLabelText(/Code reçu par SMS/), {
        target: { value: '482915' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));

      expect(await screen.findByRole('button', { name: 'Créer l’agence' })).toBeVisible();
      expect(calls.find((call) => call.path === '/api/v1/users/me/phone')?.body).toEqual({
        phone: '+2290197000000',
      });
    });

    it('crée une agence gérée par son titulaire', async () => {
      const { calls } = await renderWithUser(<NewAgency />, {
        replies: {
          'POST /api/v1/agencies': { status: 201, body: agency },
        },
      });
      fillAgency();
      expect(screen.getByRole('radio', { name: /Oui, je la gère moi-même/ })).toBeChecked();
      fireEvent.click(screen.getByRole('button', { name: 'Créer l’agence' }));

      await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/compte/agences/${agency.id}`));
      expect(calls.at(-1)?.body).toEqual({
        name: 'Bénin Auto Location',
        city: 'Cotonou',
        phone: '+2290121300000',
        selfManaged: true,
      });
      expect(screen.getByText(/Vous en êtes titulaire et gérant/)).toBeVisible();
    });

    it('crée une agence en invitant un gérant, et affiche ses erreurs sous le bon champ', async () => {
      const { calls } = await renderWithUser(<NewAgency />, {
        replies: {
          'POST /api/v1/agencies': [
            {
              status: 400,
              body: {
                statusCode: 400,
                error: 'Bad Request',
                message: ['managerPhone: numéro de mobile invalide'],
              },
            },
            { status: 201, body: { ...agency, myRoles: ['OWNER'] } },
          ],
        },
      });
      fillAgency();
      fireEvent.click(screen.getByRole('radio', { name: /Non, j’invite un gérant/ }));
      const managerPhone = screen.getByLabelText(/Numéro de téléphone/);
      fireEvent.change(managerPhone, { target: { value: '123' } });
      fireEvent.click(screen.getByRole('button', { name: 'Créer l’agence' }));
      await waitFor(() =>
        expect(managerPhone).toHaveAccessibleDescription(/Numéro de mobile invalide/),
      );

      fireEvent.change(managerPhone, { target: { value: '01 90 00 00 02' } });
      fireEvent.click(screen.getByRole('button', { name: 'Créer l’agence' }));
      await waitFor(() => expect(router.push).toHaveBeenCalled());
      expect(calls.at(-1)?.body).toMatchObject({
        selfManaged: false,
        managerPhone: '+2290190000002',
      });
    });
  });

  describe('fiche agence', () => {
    const ownerReplies = {
      [`GET ${detailPath}`]: { status: 200, body: agency },
      [`GET ${detailPath}/members`]: { status: 200, body: [me, colleague] },
      [`GET ${detailPath}/invitations`]: { status: 200, body: [] },
    };

    it('montre les rôles cumulés et laisse le titulaire retirer un gérant', async () => {
      await renderWithUser(<AgencyDetail />, {
        replies: {
          ...ownerReplies,
          [`DELETE ${detailPath}/members/${colleague.userId}`]: { status: 204 },
        },
      });
      expect(
        await screen.findByText('Vous êtes titulaire et gérant', { exact: false }),
      ).toBeVisible();
      const members = (await screen.findByRole('heading', { name: 'Membres' })).closest(
        'section',
      ) as HTMLElement;
      await within(members).findByText('Awa Agossou');
      expect(within(members).getAllByText('Titulaire')).toHaveLength(1);
      expect(within(members).getAllByText('Gérant')).toHaveLength(2);
      expect(within(members).queryByRole('button', { name: 'Quitter l’agence' })).toBeNull();

      fireEvent.click(within(members).getByRole('button', { name: 'Retirer Awa Agossou' }));
      await waitFor(() => expect(within(members).queryByText('Awa Agossou')).toBeNull());
      expect(confirm).toHaveBeenCalledWith('Retirer Awa Agossou de l’agence ?');
    });

    it('invite un gérant par SMS', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          ...ownerReplies,
          [`POST ${detailPath}/invitations`]: { status: 201, body: invitation },
        },
      });
      const card = (await screen.findByRole('heading', { name: 'Inviter un gérant' })).closest(
        'section',
      ) as HTMLElement;
      fireEvent.change(within(card).getByLabelText(/Numéro de téléphone/), {
        target: { value: '01 90 00 00 09' },
      });
      fireEvent.click(within(card).getByRole('button', { name: 'Inviter' }));
      expect(
        await within(card).findByText('Invitation envoyée par SMS au +2290190000009.'),
      ).toBeVisible();
      expect(calls.at(-1)?.body).toEqual({ phone: '+2290190000009', role: 'MANAGER' });
    });

    it('transfère la titularité avec le code SMS', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          ...ownerReplies,
          [`POST ${detailPath}/ownership/request-code`]: {
            status: 202,
            body: { message: 'Code envoyé.' },
          },
          [`POST ${detailPath}/ownership`]: {
            status: 200,
            body: { ...agency, myRoles: ['MANAGER'] },
          },
        },
      });
      const card = (
        await screen.findByRole('heading', { name: 'Transférer la titularité' })
      ).closest('section') as HTMLElement;
      await waitFor(() =>
        expect(within(card).getByLabelText('Nouveau titulaire')).toHaveValue(colleague.userId),
      );
      fireEvent.click(within(card).getByRole('button', { name: 'Recevoir un code par SMS' }));
      fireEvent.change(await within(card).findByLabelText(/Code reçu par SMS/), {
        target: { value: '482915' },
      });
      fireEvent.click(within(card).getByRole('button', { name: 'Confirmer le transfert' }));

      expect(await screen.findByText(/Titularité transférée à Awa/)).toBeVisible();
      expect(calls.find((call) => call.path.endsWith('/ownership'))?.body).toEqual({
        newOwnerId: colleague.userId,
        code: '482915',
      });
    });

    it('montre au gérant une fiche sans invitations ni transfert, et le laisse partir', async () => {
      const { calls } = await renderWithUser(<AgencyDetail />, {
        replies: {
          [`GET ${detailPath}`]: { status: 200, body: { ...agency, myRoles: ['MANAGER'] } },
          [`GET ${detailPath}/members`]: {
            status: 200,
            body: [
              { ...colleague, userId: '0196a0f8-0000-7000-8000-000000000009', roles: ['OWNER'] },
              { ...me, roles: ['MANAGER'] },
            ],
          },
          [`DELETE ${detailPath}/members/${testUser.id}`]: { status: 204 },
        },
      });
      expect(await screen.findByRole('button', { name: 'Enregistrer' })).toBeVisible();
      expect(screen.queryByRole('heading', { name: 'Inviter un gérant' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Transférer la titularité' })).toBeNull();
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
