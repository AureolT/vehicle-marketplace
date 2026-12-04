import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreatedInvitation, Invitation, InvitationDetail } from '@/lib/admin';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { InvitationDetailView } from './[id]/invitation-detail';
import { InvitationManager } from './invitation-manager';

const admin = { roles: ['ADMIN' as const] };
const INVITATION_ID = '0196a0f8-0000-7000-8000-00000000i001';

const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: INVITATION_ID,
  label: 'Propriétaires Cotonou',
  hint: '2MXA',
  maxUses: 30,
  usedCount: 1,
  expiresAt: '2027-01-31T22:59:00.000Z',
  disabledAt: null,
  createdAt: '2026-12-04T09:00:00.000Z',
  status: 'ACTIVE',
  ...overrides,
});

describe('Administration : invitations', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    navigation.params = { id: INVITATION_ID };
  });

  it('crée un code et ne le montre qu’une fois, avec le lien d’inscription', async () => {
    const created: CreatedInvitation = {
      ...invitation({ id: '0196a0f8-0000-7000-8000-00000000i002', label: 'Agence Akwaba' }),
      usedCount: 0,
      maxUses: 5,
      code: 'DHN-7K4Q-2MXA',
    };
    const api = await renderWithUser(<InvitationManager />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/invitations': { status: 200, body: [invitation()] },
        'POST /api/v1/admin/invitations': { status: 201, body: created },
      },
    });
    expect(await screen.findByRole('link', { name: 'Propriétaires Cotonou' })).toHaveAttribute(
      'href',
      `/compte/administration/invitations/${INVITATION_ID}`,
    );
    expect(screen.getByText(/…2MXA · 1 sur 30/)).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Libellé/), { target: { value: 'Agence Akwaba' } });
    fireEvent.change(screen.getByLabelText(/Nombre de comptes/), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/Valable jusqu’au/), {
      target: { value: '2027-01-31' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le code' }));

    expect(await screen.findByLabelText('Code d’invitation')).toHaveTextContent('DHN-7K4Q-2MXA');
    expect(screen.getByText(/inscription\?invitation=DHN-7K4Q-2MXA/)).toBeVisible();
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      label: 'Agence Akwaba',
      maxUses: 5,
      expiresAt: '2027-01-31T23:59:00+01:00',
    });
    expect(screen.getByRole('link', { name: 'Agence Akwaba' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'J’ai noté le code' }));
    expect(screen.queryByText('DHN-7K4Q-2MXA')).toBeNull();
    expect(screen.getByRole('button', { name: 'Créer le code' })).toBeVisible();
  });

  it('affiche les erreurs de l’API sous les champs', async () => {
    await renderWithUser(<InvitationManager />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/invitations': { status: 200, body: [] },
        'POST /api/v1/admin/invitations': {
          status: 400,
          body: {
            statusCode: 400,
            error: 'Bad Request',
            message: ['label: obligatoire', 'expiresAt: la date doit être dans le futur'],
          },
        },
      },
    });
    expect(await screen.findByText('Aucun code pour l’instant.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Créer le code' }));
    expect(await screen.findByText('Obligatoire')).toBeVisible();
    expect(screen.getByText('La date doit être dans le futur')).toBeVisible();
  });

  it('montre les comptes créés et désactive le code', async () => {
    const detail: InvitationDetail = {
      ...invitation(),
      accounts: [
        {
          id: '0196a0f8-0000-7000-8000-00000000u001',
          firstName: 'Koffi',
          lastName: 'Mensah',
          email: 'koffi@example.com',
          createdAt: '2026-12-04T10:00:00.000Z',
        },
      ],
    };
    const api = await renderWithUser(<InvitationDetailView />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/invitations/${INVITATION_ID}`]: { status: 200, body: detail },
        [`POST /api/v1/admin/invitations/${INVITATION_ID}/disable`]: {
          status: 200,
          body: invitation({ status: 'DISABLED', disabledAt: '2026-12-04T11:00:00.000Z' }),
        },
      },
    });
    expect(await screen.findByRole('link', { name: 'Koffi Mensah' })).toHaveAttribute(
      'href',
      '/compte/administration/comptes/0196a0f8-0000-7000-8000-00000000u001',
    );
    expect(screen.getByText('Actif')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Désactiver le code' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer la désactivation' }));
    expect(await screen.findByText('Désactivé')).toBeVisible();
    expect(screen.getByText('Désactivé le')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Désactiver le code' })).toBeNull();
    await waitFor(() =>
      expect(api.calls.some((call) => call.path.endsWith('/disable'))).toBe(true),
    );
  });
});
