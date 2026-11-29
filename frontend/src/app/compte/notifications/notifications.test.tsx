import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '@/lib/api/client';
import { renderWithUser } from '@/test/render-with-user';
import { AccountNav } from '../account-nav';
import { NotificationList } from './notification-list';

const rejected: AppNotification = {
  id: '0196a0f8-0000-7000-8000-0000000000n1',
  type: 'VERIFICATION_REJECTED',
  title: 'Pièce d’identité refusée',
  body: 'Votre pièce d’identité n’a pas pu être validée. Motif : pièce illisible.',
  link: '/compte/verification#identite',
  readAt: null,
  createdAt: '2026-11-29T10:00:00.000Z',
};
const approved: AppNotification = {
  ...rejected,
  id: '0196a0f8-0000-7000-8000-0000000000n2',
  type: 'VERIFICATION_APPROVED',
  title: 'Permis de conduire vérifié',
  body: 'Votre permis de conduire a été validé.',
  link: '/compte/verification#permis',
  readAt: '2026-11-29T09:30:00.000Z',
};
const page = (data: AppNotification[], unreadCount: number) => ({
  status: 200,
  body: { data, nextCursor: null, unreadCount },
});

describe('Notifications', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('affiche les notifications, les non lues en évidence, avec un lien vers la page concernée', async () => {
    await renderWithUser(<NotificationList />, {
      replies: { 'GET /api/v1/notifications': page([rejected, approved], 1) },
    });
    expect(
      await screen.findByRole('heading', { name: 'Non lue : Pièce d’identité refusée' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Permis de conduire vérifié' })).toBeInTheDocument();
    expect(screen.getByText(/Motif : pièce illisible/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Voir' })[0]).toHaveAttribute(
      'href',
      '/compte/verification#identite',
    );
    expect(screen.getAllByRole('button', { name: 'Marquer comme lue' })).toHaveLength(1);
  });

  it('marque une notification comme lue et met à jour le compteur du menu', async () => {
    const api = await renderWithUser(
      <>
        <AccountNav />
        <NotificationList />
      </>,
      {
        replies: {
          'GET /api/v1/notifications': page([rejected, approved], 1),
          [`POST /api/v1/notifications/${rejected.id}/read`]: { status: 204 },
        },
      },
    );
    expect(
      await screen.findByRole('link', { name: 'Notifications 1 non lue' }),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Marquer comme lue' }));

    expect(await screen.findByRole('link', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marquer comme lue' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.calls.some((c) => c.path === `/api/v1/notifications/${rejected.id}/read`)).toBe(
        true,
      ),
    );
  });

  it('marque tout comme lu', async () => {
    await renderWithUser(<NotificationList />, {
      replies: {
        'GET /api/v1/notifications': page(
          [rejected, { ...rejected, id: '0196a0f8-0000-7000-8000-0000000000n3' }],
          2,
        ),
        'POST /api/v1/notifications/read-all': { status: 204 },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tout marquer comme lu' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Marquer comme lue' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: 'Tout marquer comme lu' })).not.toBeInTheDocument();
  });

  it('indique qu’il n’y a aucune notification', async () => {
    await renderWithUser(<NotificationList />);
    expect(
      await screen.findByText('Vous n’avez aucune notification pour le moment.'),
    ).toBeInTheDocument();
  });
});
