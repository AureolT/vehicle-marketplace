import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { UserProfile } from '@/lib/api/client';
import { ToastProvider } from '@/components/ui/toast';
import { CurrentUserProvider } from '@/lib/current-user';
import { mockApi } from './api-mock';

export const testUser: UserProfile = {
  id: '0196a0f8-5a3e-7c39-9d1e-2b4f6a8c0e12',
  phone: '+2290197000000',
  phoneVerified: true,
  email: 'aicha@example.com',
  emailVerified: false,
  firstName: 'Aïcha',
  lastName: 'Dossou',
  roles: ['RENTER'],
  hasPassword: true,
  createdAt: '2026-11-26T08:00:00.000Z',
};

export const NONE = {
  status: 'NONE' as const,
  requestId: null,
  documentExpiresOn: null,
  rejectionReason: null,
  reviewerNote: null,
};

type Replies = Parameters<typeof mockApi>[0];

export async function renderWithUser(
  ui: ReactNode,
  { user = {}, replies = {} }: { user?: Partial<UserProfile>; replies?: Replies } = {},
) {
  const api = mockApi({
    'GET /api/v1/auth/me': { status: 200, body: { ...testUser, ...user } },
    'GET /api/v1/agencies/mine': { status: 200, body: [] },
    'GET /api/v1/verification/me': { status: 200, body: { identity: NONE, driverLicense: NONE } },
    'GET /api/v1/agencies/*/vehicles': { status: 200, body: [] },
    'GET /api/v1/cities': {
      status: 200,
      body: [
        { id: '0196a0f8-0000-7000-8000-0000000c0001', name: 'Cotonou', slug: 'cotonou' },
        { id: '0196a0f8-0000-7000-8000-0000000c0002', name: 'Parakou', slug: 'parakou' },
      ],
    },
    'GET /api/v1/vehicles/*/unavailabilities': { status: 200, body: [] },
    'GET /api/v1/vehicles/*/documents': {
      status: 200,
      body: {
        insuranceExpiresOn: null,
        inspectionExpiresOn: null,
        approvedAt: null,
        pendingRequest: null,
      },
    },
    'GET /api/v1/agencies/*/verification': {
      status: 200,
      body: {
        agencyStatus: 'PENDING_VERIFICATION',
        ownerIdentityStatus: 'NONE',
        latestRequest: null,
      },
    },
    'GET /api/v1/bookings/*/renter-reviews': {
      status: 200,
      body: {
        rating: {
          count: 0,
          average: null,
          vehicleAverage: null,
          punctualityAverage: null,
          communicationAverage: null,
        },
        data: [],
        page: 1,
        pageSize: 10,
        total: 0,
      },
    },
    'GET /api/v1/notifications': {
      status: 200,
      body: { data: [], nextCursor: null, unreadCount: 0 },
    },
    ...replies,
  });
  render(
    <ToastProvider>
      <CurrentUserProvider>
        <span data-testid="user-ready" hidden />
        {ui}
      </CurrentUserProvider>
    </ToastProvider>,
  );
  await screen.findByTestId('user-ready');
  return api;
}
