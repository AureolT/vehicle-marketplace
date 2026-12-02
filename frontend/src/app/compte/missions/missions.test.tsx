import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { MissionDetail } from './[id]/mission-detail';
import { MissionsList } from './missions-list';

const MISSION_ID = '0196a0f8-0000-7000-8000-00000000b001';

const driverAgency = {
  id: '0196a0f8-0000-7000-8000-000000000001',
  name: 'Houénou Auto',
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'VERIFIED' as const,
  myRoles: ['DRIVER' as const],
  createdAt: '2026-11-26T08:00:00.000Z',
};

const mission = (overrides: Record<string, unknown> = {}) => ({
  id: MISSION_ID,
  reference: 'DH-7K3M9QX2',
  status: 'CONFIRMED',
  agency: { name: 'Houénou Auto' },
  vehicle: {
    make: 'Toyota',
    model: 'Land Cruiser Prado',
    year: 2021,
    color: 'Blanc',
    registrationNumber: 'RB 1290 BK',
  },
  startsOn: '2026-12-20',
  endsOn: '2026-12-22',
  days: 3,
  pickup: { city: 'Cotonou', district: 'Haie Vive' },
  renter: { firstName: 'Fatou', lastName: 'Sow', phone: '+2290195000012' },
  ...overrides,
});

describe('Missions du chauffeur', () => {
  afterEach(() => vi.unstubAllGlobals());

  const replies = (missions: unknown[]) => ({
    'GET /api/v1/agencies/mine': { status: 200, body: [driverAgency] },
    'GET /api/v1/bookings/missions': {
      status: 200,
      body: { data: missions, page: 1, pageSize: 20, total: missions.length },
    },
  });

  it('liste les missions à venir avec la plaque et le numéro du client payé', async () => {
    await renderWithUser(<MissionsList />, { replies: replies([mission()]) });
    expect(
      await screen.findByText(/Toyota Land Cruiser Prado 2021 · Blanc · RB 1290 BK/),
    ).toBeVisible();
    expect(screen.getByText(/confiées par Houénou Auto/)).toBeVisible();
    expect(screen.getByText('Confirmée')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Appeler le client' })).toHaveAttribute(
      'href',
      'tel:+2290195000012',
    );
    expect(screen.queryByText(/FCFA/)).toBeNull();
  });

  it('cache le numéro tant que la réservation n’est pas payée', async () => {
    await renderWithUser(<MissionsList />, {
      replies: replies([
        mission({
          status: 'ACCEPTED',
          renter: { firstName: 'Fatou', lastName: 'S.', phone: null },
        }),
      ]),
    });
    expect(await screen.findByText(/s’afficheront une fois la réservation payée/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Appeler le client' })).toBeNull();
  });

  it('affiche les missions passées depuis l’adresse', async () => {
    navigation.search = new URLSearchParams('periode=passees');
    await renderWithUser(<MissionsList />, { replies: replies([]) });
    expect(await screen.findByText('Aucune mission terminée.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Passées' })).toHaveAttribute('aria-current', 'page');
    const url = (vi.mocked(fetch).mock.calls as unknown as [Request][])
      .map(([request]) => new URL(request.url))
      .find(({ pathname }) => pathname === '/api/v1/bookings/missions');
    expect(url?.searchParams.get('period')).toBe('past');
  });

  it('explique une mission retirée ou annulée', async () => {
    navigation.params = { id: MISSION_ID };
    await renderWithUser(<MissionDetail />, {
      replies: {
        'GET /api/v1/bookings/missions/*': {
          status: 404,
          body: { statusCode: 404, error: 'Not Found', message: 'Mission introuvable' },
        },
      },
    });
    expect(await screen.findByText(/ne vous est plus confiée/)).toBeVisible();
  });
});
