import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { CancelBooking } from './[id]/annuler/cancel-booking';
import { BookingDetail } from './[id]/booking-detail';
import { BookingsList } from './bookings-list';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

const booking = (overrides: Record<string, unknown> = {}) => ({
  id: BOOKING_ID,
  reference: 'DH-7K3M9QX2',
  status: 'PENDING',
  vehicle: {
    id: '0196a0f8-0000-7000-8000-00000000a001',
    make: 'Toyota',
    model: 'RAV4',
    year: 2020,
    city: 'Cotonou',
    district: 'Cadjèhoun',
    registrationNumber: null,
    coverPhoto: null,
  },
  publisher: { kind: 'AGENCY', displayName: 'Cotonou Auto Location', badge: 'Agence vérifiée' },
  contactPhone: null,
  startsOn: '2026-12-12',
  endsOn: '2026-12-18',
  days: 7,
  withDriver: false,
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
  },
  respondBy: inHours(20),
  payBy: null,
  declineReason: null,
  declineComment: null,
  cancellation: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  ...overrides,
});

describe('Mes réservations', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('liste les réservations avec leur statut et la prochaine étape', async () => {
    await renderWithUser(<BookingsList />, {
      replies: {
        'GET /api/v1/bookings/mine': {
          status: 200,
          body: {
            data: [
              booking(),
              booking({
                id: '0196a0f8-0000-7000-8000-00000000b002',
                status: 'ACCEPTED',
                payBy: inHours(5),
              }),
            ],
            nextCursor: null,
          },
        },
      },
    });
    expect(await screen.findByText('En attente de réponse')).toBeVisible();
    expect(screen.getByText(/Réponse du propriétaire attendue dans (19|20) h/)).toBeVisible();
    expect(screen.getByText('Acceptée, à payer')).toBeVisible();
    expect(screen.getByText(/À payer dans (4|5) h/)).toBeVisible();
    expect(screen.getAllByRole('link', { name: /Toyota RAV4/ })[0]).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}`,
    );
  });

  it('propose de chercher un véhicule quand il n’y a aucune réservation', async () => {
    await renderWithUser(<BookingsList />, {
      replies: {
        'GET /api/v1/bookings/mine': { status: 200, body: { data: [], nextCursor: null } },
      },
    });
    expect(await screen.findByText('Vous n’avez encore aucune réservation.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Trouver un véhicule' })).toHaveAttribute('href', '/');
  });

  it('confirme l’envoi d’une demande et propose de la retirer', async () => {
    navigation.params = { id: BOOKING_ID };
    navigation.search = new URLSearchParams('envoyee=1');
    await renderWithUser(<BookingDetail />, {
      replies: { 'GET /api/v1/bookings/mine/*': { status: 200, body: booking() } },
    });
    expect(await screen.findByText(/Demande envoyée à Cotonou Auto Location/)).toBeVisible();
    expect(screen.getByText('Référence DH-7K3M9QX2')).toBeVisible();
    expect(screen.getByText('« Mariage à Ouidah le 13. »')).toBeVisible();
    expect(screen.getByText(/téléphone du loueur vous sont donnés une fois/)).toBeVisible();
    expect(screen.queryByText('Immatriculation')).toBeNull();
    expect(screen.getByRole('link', { name: 'Retirer ma demande' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}/annuler`,
    );
  });

  it('explique un refus avec son motif et propose de chercher ailleurs', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<BookingDetail />, {
      replies: {
        'GET /api/v1/bookings/mine/*': {
          status: 200,
          body: booking({ status: 'DECLINED', declineReason: 'VEHICLE_UNAVAILABLE' }),
        },
      },
    });
    expect(
      await screen.findByText(
        /ne peut pas vous louer ce véhicule \(motif : véhicule indisponible\)/,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: /Annuler|Retirer/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Chercher un autre véhicule' })).toBeVisible();
  });

  it('montre le remboursement d’une réservation annulée par le loueur', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<BookingDetail />, {
      replies: {
        'GET /api/v1/bookings/mine/*': {
          status: 200,
          body: booking({
            status: 'CANCELLED',
            cancellation: {
              cancelledAt: '2026-12-05T10:00:00.000Z',
              cancelledBy: 'OWNER',
              reason: 'BREAKDOWN_OR_ACCIDENT',
              renterRefundAmount: 257_500,
              retainedAmount: 0,
            },
          }),
        },
      },
    });
    expect(
      await screen.findByText(
        /Cotonou Auto Location a annulé cette réservation \(panne ou accident\)/,
      ),
    ).toBeVisible();
    expect(screen.getByText(/257\s500 FCFA vous sont remboursés/)).toBeVisible();
  });

  it('donne la plaque et le téléphone du loueur une fois la réservation payée', async () => {
    navigation.params = { id: BOOKING_ID };
    navigation.search = new URLSearchParams();
    await renderWithUser(<BookingDetail />, {
      replies: {
        'GET /api/v1/bookings/mine/*/refunds': { status: 200, body: [] },
        'GET /api/v1/bookings/mine/*': {
          status: 200,
          body: booking({
            status: 'CONFIRMED',
            paidAt: '2026-12-02T10:00:00.000Z',
            vehicle: { ...booking().vehicle, registrationNumber: 'RB 4821 BJ' },
            contactPhone: '+2290197550000',
          }),
        },
      },
    });
    expect(await screen.findByText('RB 4821 BJ')).toBeVisible();
    expect(screen.getByRole('link', { name: '+229 01 97 55 00 00' })).toHaveAttribute(
      'href',
      'tel:+2290197550000',
    );
    expect(screen.getByText('Téléphone de Cotonou Auto Location')).toBeVisible();
  });
});

describe('Annuler une réservation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('montre la retenue d’une annulation tardive puis annule', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<CancelBooking />, {
      replies: {
        'GET /api/v1/bookings/mine/*': { status: 200, body: booking({ status: 'CONFIRMED' }) },
        'GET /api/v1/bookings/mine/*/cancellation': {
          status: 200,
          body: {
            cancellable: true,
            problem: null,
            paid: true,
            late: true,
            freeUntil: '2026-12-09T23:00:00.000Z',
            renterRefundAmount: 178_750,
            retainedAmount: 78_750,
            retainedCommissionAmount: 7_875,
          },
        },
        'POST /api/v1/bookings/mine/*/cancel': {
          status: 200,
          body: booking({ status: 'CANCELLED' }),
        },
      },
    });

    expect(await screen.findByText(/la moitié du prix de la location est retenue/)).toBeVisible();
    expect(screen.getByText(/^− 78\s750 FCFA$/)).toBeVisible();
    expect(screen.getByText(/^178\s750 FCFA$/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Pourquoi annulez-vous ? (facultatif)'), {
      target: { value: 'PLANS_CHANGED' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/compte/reservations/${BOOKING_ID}`),
    );
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      reason: 'PLANS_CHANGED',
    });
  });

  it('retire gratuitement une demande non payée', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<CancelBooking />, {
      replies: {
        'GET /api/v1/bookings/mine/*': { status: 200, body: booking() },
        'GET /api/v1/bookings/mine/*/cancellation': {
          status: 200,
          body: {
            cancellable: true,
            problem: null,
            paid: false,
            late: false,
            freeUntil: '2026-12-09T23:00:00.000Z',
            renterRefundAmount: 0,
            retainedAmount: 0,
            retainedCommissionAmount: 0,
          },
        },
      },
    });
    expect(await screen.findByText(/Rien n’a encore été payé/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retirer ma demande' })).toBeEnabled();
  });

  it('explique pourquoi l’annulation est impossible', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<CancelBooking />, {
      replies: {
        'GET /api/v1/bookings/mine/*': { status: 200, body: booking({ status: 'CONFIRMED' }) },
        'GET /api/v1/bookings/mine/*/cancellation': {
          status: 200,
          body: {
            cancellable: false,
            problem: 'Le départ est passé : l’annulation n’est plus possible.',
            paid: true,
            late: false,
            freeUntil: '2026-12-09T23:00:00.000Z',
            renterRefundAmount: 0,
            retainedAmount: 0,
            retainedCommissionAmount: 0,
          },
        },
      },
    });
    expect(await screen.findByText(/Le départ est passé/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /annulation/ })).toBeNull();
  });
});
