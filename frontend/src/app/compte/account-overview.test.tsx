import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/api-mock';
import { AccountOverview } from './account-overview';

const replace = vi.fn();
const router = { push: vi.fn(), replace };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const user = {
  id: '0196a0f8-5a3e-7c39-9d1e-2b4f6a8c0e12',
  phone: '+2290197000000',
  phoneVerified: false,
  email: 'aicha@example.com',
  emailVerified: false,
  firstName: 'Aïcha',
  lastName: 'Dossou',
  roles: ['RENTER'],
  hasPassword: true,
  createdAt: '2026-11-26T08:00:00.000Z',
};

describe('Page compte', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fait vérifier le numéro par code SMS, puis le marque comme vérifié', async () => {
    const { calls } = mockApi({
      'GET /api/v1/auth/me': { status: 200, body: user },
      'POST /api/v1/users/me/phone/request-code': { status: 202, body: { message: 'ok' } },
      'POST /api/v1/users/me/phone/verify': {
        status: 200,
        body: { ...user, phoneVerified: true },
      },
    });
    render(<AccountOverview />);

    fireEvent.click(await screen.findByRole('button', { name: 'Recevoir un code par SMS' }));
    fireEvent.change(await screen.findByLabelText(/Code reçu par SMS/), {
      target: { value: '482915' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Vérifiez votre numéro' })).toBeNull(),
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /api/v1/auth/me',
      'POST /api/v1/users/me/phone/request-code',
      'POST /api/v1/users/me/phone/verify',
    ]);
    expect(calls[2]?.body).toEqual({ code: '482915' });
    expect(screen.getAllByText('Vérifié')).toHaveLength(1);
  });

  it('renvoie vers la connexion sans session', async () => {
    mockApi({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { statusCode: 401, error: 'Unauthorized', message: 'Authentification requise.' },
      },
    });
    render(<AccountOverview />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/connexion?suite=/compte'));
  });
});
