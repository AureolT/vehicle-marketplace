import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { OwnerCancel } from './[id]/annuler/owner-cancel';
import { ReceivedDetail } from './[id]/received-detail';
import { ReceivedList } from './received-list';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const AGENCY_ID = '0196a0f8-0000-7000-8000-000000000001';
const DRIVER_ID = '0196a0f8-0000-7000-8000-00000000d001';
const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();
const owner = { roles: ['RENTER' as const, 'OWNER' as const] };

const agency = {
  id: AGENCY_ID,
  name: 'Bill car',
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'VERIFIED' as const,
  myRoles: ['OWNER' as const, 'MANAGER' as const],
  createdAt: '2026-11-26T08:00:00.000Z',
};

const summary = (overrides: Record<string, unknown> = {}) => ({
  id: BOOKING_ID,
  reference: 'DH-7K3M9QX2',
  status: 'PENDING',
  vehicle: {
    id: '0196a0f8-0000-7000-8000-00000000a001',
    make: 'Toyota',
    model: 'RAV4',
    year: 2020,
  },
  agency: null,
  renter: { firstName: 'Rodrigue', lastName: 'Agossou' },
  startsOn: '2026-12-12',
  endsOn: '2026-12-18',
  days: 7,
  withDriver: false,
  driver: null,
  totalAmount: 157_500,
  respondBy: inHours(3),
  payBy: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  ...overrides,
});

const detail = (overrides: Record<string, unknown> = {}) => ({
  ...summary(),
  renter: {
    firstName: 'Rodrigue',
    lastName: 'Agossou',
    memberSince: '2026-08-01T09:00:00.000Z',
    phoneVerified: true,
    phone: null,
    identityVerified: true,
    driverLicenseVerified: true,
    completedRentals: 3,
  },
  message: 'Mariage à Ouidah le 13.',
  price: {
    currency: 'XOF',
    dailyPrice: 25_000,
    baseAmount: 175_000,
    discountPercent: 10,
    discountAmount: 17_500,
    driverDailyPrice: null,
    driverAmount: 0,
    totalAmount: 157_500,
    depositAmount: 100_000,
    commissionRateBps: 1000,
    commissionAmount: 15_750,
    payoutAmount: 141_750,
  },
  respondedAt: null,
  declineReason: null,
  declineComment: null,
  cancellation: null,
  available: true,
  ...overrides,
});

describe('Demandes reçues', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('liste les demandes à traiter avec le délai de réponse', async () => {
    await renderWithUser(<ReceivedList />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received': {
          status: 200,
          body: { data: [summary()], page: 1, pageSize: 20, total: 1 },
        },
      },
    });
    expect(await screen.findByText('Rodrigue Agossou')).toBeVisible();
    expect(screen.getByText('À traiter', { selector: 'span' })).toBeVisible();
    expect(screen.getByText(/Répondre dans (2|3) h/)).toBeVisible();
    expect(screen.getByRole('link', { name: /Rodrigue Agossou/ })).toHaveAttribute(
      'href',
      `/compte/demandes/${BOOKING_ID}`,
    );
    expect(screen.getByRole('link', { name: 'À traiter' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByLabelText('Véhicules')).toBeNull();
  });

  it('filtre par statut et par agence depuis l’adresse', async () => {
    navigation.search = new URLSearchParams(`statut=payees&agence=${AGENCY_ID}`);
    await renderWithUser(<ReceivedList />, {
      replies: {
        'GET /api/v1/agencies/mine': { status: 200, body: [agency] },
        'GET /api/v1/bookings/received': {
          status: 200,
          body: { data: [], page: 1, pageSize: 20, total: 0 },
        },
      },
    });
    expect(await screen.findByText('Aucune réservation payée.')).toBeVisible();
    expect(screen.getByLabelText('Véhicules')).toHaveValue(AGENCY_ID);
    const fetched = (vi.mocked(fetch).mock.calls as unknown as [Request][])
      .map(([request]) => new URL(request.url))
      .find((url) => url.pathname === '/api/v1/bookings/received');
    expect(fetched?.searchParams.get('status')).toBe('CONFIRMED');
    expect(fetched?.searchParams.get('agencyId')).toBe(AGENCY_ID);
    fireEvent.change(screen.getByLabelText('Véhicules'), { target: { value: '' } });
    expect(router.replace).toHaveBeenCalledWith('/compte/demandes?statut=payees');
  });

  it('montre le locataire, le versement et accepte la demande', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<ReceivedDetail />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': { status: 200, body: detail() },
        'POST /api/v1/bookings/received/*/accept': {
          status: 200,
          body: detail({ status: 'ACCEPTED', payBy: inHours(12), available: null }),
        },
      },
    });
    expect(
      await screen.findByRole('heading', { name: 'Demande de Rodrigue Agossou' }),
    ).toBeVisible();
    const checks = within(screen.getByRole('list', { name: 'Vérifications du locataire' }));
    expect(checks.getByText('Identité vérifiée')).toBeVisible();
    expect(screen.getByText(/3 locations terminées/)).toBeVisible();
    expect(
      screen.getByText(/Son numéro vous est donné une fois la réservation payée/),
    ).toBeVisible();
    expect(screen.getByText('« Mariage à Ouidah le 13. »')).toBeVisible();
    expect(screen.getByText('Le véhicule est libre sur toute la période.')).toBeVisible();
    expect(screen.getByText('Commission Dohoun (10 %)')).toBeVisible();
    expect(screen.getByText('Versement au départ').nextSibling).toHaveTextContent(/141\s750/);

    fireEvent.click(screen.getByRole('button', { name: 'Accepter la demande' }));
    expect(await screen.findByText(/Demande acceptée : les dates sont bloquées/)).toBeVisible();
    expect(api.calls.some((entry) => entry.path.endsWith('/accept'))).toBe(true);
    expect(screen.getByRole('link', { name: 'Annuler la réservation' })).toHaveAttribute(
      'href',
      `/compte/demandes/${BOOKING_ID}/annuler`,
    );
  });

  it('refuse avec un motif obligatoire et un commentaire', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<ReceivedDetail />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': { status: 200, body: detail() },
        'POST /api/v1/bookings/received/*/decline': {
          status: 200,
          body: detail({
            status: 'DECLINED',
            declineReason: 'OTHER',
            declineComment: 'Révision prévue.',
            respondedAt: '2026-12-01T10:00:00.000Z',
            available: null,
          }),
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le refus' }));
    expect(await screen.findByText('Choisissez un motif.')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Motif du refus'), {
      target: { value: 'RENTER_PROFILE' },
    });
    expect(screen.getByText(/le locataire ne le voit pas/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Motif du refus'), { target: { value: 'OTHER' } });
    fireEvent.change(screen.getByLabelText('Commentaire (facultatif)'), {
      target: { value: 'Révision prévue.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le refus' }));
    expect(await screen.findByText(/Demande refusée \(motif : autre motif\)/)).toBeVisible();
    const decline = api.calls.find((entry) => entry.path.endsWith('/decline'));
    expect(decline?.body).toEqual({ reason: 'OTHER', comment: 'Révision prévue.' });
  });

  it('ne propose que le refus quand les dates ne sont plus libres', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ReceivedDetail />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': { status: 200, body: detail({ available: false }) },
      },
    });
    expect(await screen.findByText(/Ces dates ne sont plus libres/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Accepter la demande' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refuser' }));
    expect(screen.getByLabelText('Motif du refus')).toHaveValue('VEHICLE_UNAVAILABLE');
  });

  it('affiche l’erreur de l’API quand la demande a déjà expiré', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ReceivedDetail />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': { status: 200, body: detail() },
        'POST /api/v1/bookings/received/*/accept': {
          status: 409,
          body: { statusCode: 409, error: 'Conflict', message: 'Cette demande a expiré.' },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Accepter la demande' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cette demande a expiré.');
  });

  it('donne le numéro du locataire une fois la réservation payée', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ReceivedDetail />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': {
          status: 200,
          body: detail({
            status: 'CONFIRMED',
            available: null,
            renter: { ...detail().renter, phone: '+2290197550000' },
          }),
        },
      },
    });
    expect(await screen.findByRole('link', { name: '+229 01 97 55 00 00' })).toHaveAttribute(
      'href',
      'tel:+2290197550000',
    );
    expect(screen.queryByText(/Son numéro vous est donné/)).toBeNull();
  });

  it('affecte un chauffeur à une location avec chauffeur d’une agence', async () => {
    navigation.params = { id: BOOKING_ID };
    const accepted = detail({
      status: 'CONFIRMED',
      withDriver: true,
      agency: { id: AGENCY_ID, name: 'Bill car' },
      available: null,
    });
    const api = await renderWithUser(<ReceivedDetail />, {
      replies: {
        'GET /api/v1/agencies/mine': { status: 200, body: [agency] },
        'GET /api/v1/bookings/received/*/drivers': {
          status: 200,
          body: [
            {
              id: DRIVER_ID,
              firstName: 'Brice',
              lastName: 'Zinsou',
              driverLicenseVerified: true,
              available: true,
              assigned: false,
            },
            {
              id: '0196a0f8-0000-7000-8000-00000000d002',
              firstName: 'Paul',
              lastName: 'Hounkpè',
              driverLicenseVerified: false,
              available: true,
              assigned: false,
            },
          ],
        },
        'GET /api/v1/bookings/received/*': { status: 200, body: accepted },
        'PUT /api/v1/bookings/received/*/driver': {
          status: 200,
          body: { ...accepted, driver: { id: DRIVER_ID, firstName: 'Brice', lastName: 'Zinsou' } },
        },
      },
    });
    const card = await screen.findByRole('region', { name: 'Chauffeur' });
    expect(await within(card).findByRole('radio', { name: /Paul Hounkpè/ })).toBeDisabled();
    expect(within(card).getByText('permis non vérifié')).toBeVisible();
    fireEvent.click(within(card).getByRole('radio', { name: /Brice Zinsou/ }));
    fireEvent.click(within(card).getByRole('button', { name: 'Affecter ce chauffeur' }));
    expect(await within(card).findByText('Brice Zinsou assure cette location.')).toBeVisible();
    const put = api.calls.find((entry) => entry.method === 'PUT');
    expect(put?.body).toEqual({ driverId: DRIVER_ID });
  });

  it('annule une réservation payée avec un motif obligatoire', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<OwnerCancel />, {
      user: owner,
      replies: {
        'GET /api/v1/bookings/received/*': {
          status: 200,
          body: detail({ status: 'CONFIRMED', available: null }),
        },
        'POST /api/v1/bookings/received/*/cancel': {
          status: 200,
          body: detail({ status: 'CANCELLED', available: null }),
        },
      },
    });
    expect(await screen.findByText(/remboursé en totalité : 257\s500/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));
    expect(await screen.findByText('Choisissez un motif.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Motif de l’annulation'), {
      target: { value: 'BREAKDOWN_OR_ACCIDENT' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/compte/demandes/${BOOKING_ID}`));
    const cancel = api.calls.find((entry) => entry.path.endsWith('/cancel'));
    expect(cancel?.body).toEqual({ reason: 'BREAKDOWN_OR_ACCIDENT' });
  });

  it('renvoie vers le refus pour une demande encore en attente', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<OwnerCancel />, {
      user: owner,
      replies: { 'GET /api/v1/bookings/received/*': { status: 200, body: detail() } },
    });
    expect(await screen.findByText(/refusez-la plutôt/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Confirmer l’annulation' })).toBeNull();
  });
});
