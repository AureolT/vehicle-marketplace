import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CurrentUserProvider } from '@/lib/current-user';
import { mockApi } from '@/test/api-mock';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { renderWithUser, testUser } from '@/test/render-with-user';
import { AccountOverview } from './account-overview';

describe('Page compte', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fait vérifier le numéro par code SMS, puis le marque comme vérifié', async () => {
    const { calls } = await renderWithUser(<AccountOverview />, {
      user: { phoneVerified: false },
      replies: {
        'POST /api/v1/users/me/phone/request-code': { status: 202, body: { message: 'ok' } },
        'GET /api/v1/agency-invitations': { status: 200, body: [] },
        'POST /api/v1/users/me/phone/verify': {
          status: 200,
          body: { ...testUser, phoneVerified: true },
        },
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code par SMS' }));
    fireEvent.change(await screen.findByLabelText(/Code reçu par SMS/), {
      target: { value: '482915' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Vérifiez votre numéro' })).toBeNull(),
    );
    await waitFor(() =>
      expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
        'GET /api/v1/auth/me',
        'GET /api/v1/agencies/mine',
        'POST /api/v1/users/me/phone/request-code',
        'POST /api/v1/users/me/phone/verify',
        'GET /api/v1/agency-invitations',
      ]),
    );
    expect(calls[3]?.body).toEqual({ code: '482915' });
    expect(screen.getAllByText('Vérifié')).toHaveLength(1);
    expect(screen.getByText('Numéro vérifié.')).toBeVisible();
  });

  it('renvoie vers la connexion sans session, en mémorisant la page demandée', async () => {
    navigation.pathname = '/compte/agences';
    mockApi({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { statusCode: 401, error: 'Unauthorized', message: 'Authentification requise.' },
      },
    });
    renderWithToasts(
      <CurrentUserProvider>
        <AccountOverview />
      </CurrentUserProvider>,
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/connexion?suite=%2Fcompte%2Fagences'),
    );
  });
});
