import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { BookingRequest } from './booking-request';

const VEHICLE_ID = '0196a0f8-0000-7000-8000-00000000a001';
const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';

const listing = (overrides: Record<string, unknown> = {}) => ({
  id: VEHICLE_ID,
  make: 'Toyota',
  model: 'RAV4',
  year: 2020,
  category: 'SUV',
  transmission: 'AUTOMATIC',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  city: { id: '0196a0f8-0000-7000-8000-0000000c0001', name: 'Cotonou', slug: 'cotonou' },
  district: 'Cadjèhoun',
  currency: 'XOF',
  dailyPrice: 25_000,
  driverOption: 'BOTH',
  driverDailyPrice: 10_000,
  coverPhoto: null,
  publisher: { kind: 'AGENCY', displayName: 'Cotonou Auto Location', badge: 'Agence vérifiée' },
  quote: {
    days: 7,
    rentalAmount: 175_000,
    discountPercent: 10,
    discountAmount: 17_500,
    driverAmount: 0,
    totalAmount: 157_500,
    depositAmount: 100_000,
    withDriver: false,
  },
  publishedAt: '2026-11-20T08:00:00.000Z',
  color: 'Gris',
  description: null,
  weeklyDiscountPercent: 10,
  monthlyDiscountPercent: null,
  depositAmount: 100_000,
  dailyMileageLimitKm: null,
  minRentalDays: 1,
  maxRentalDays: 30,
  noticeDays: 1,
  photos: [],
  available: true,
  ...overrides,
});

const eligible = {
  eligible: true,
  phoneVerified: true,
  identity: 'VERIFIED',
  driverLicense: 'VERIFIED',
  missing: [],
};

describe('Demande de réservation', () => {
  beforeEach(() => {
    navigation.params = { id: VEHICLE_ID };
    navigation.search = new URLSearchParams('debut=2026-12-12&fin=2026-12-18');
    sessionStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('envoie la demande au prix affiché, avec le message, puis ouvre la réservation', async () => {
    const api = await renderWithUser(<BookingRequest />, {
      replies: {
        'GET /api/v1/listings/*': { status: 200, body: listing() },
        'GET /api/v1/bookings/eligibility': { status: 200, body: eligible },
        'POST /api/v1/bookings': { status: 201, body: { id: BOOKING_ID } },
      },
    });

    expect(await screen.findByRole('heading', { name: 'Toyota RAV4 2020' })).toBeVisible();
    expect(screen.getByText('Cotonou Auto Location · Agence vérifiée')).toBeVisible();
    expect(screen.getByRole('button', { name: /157\s500 FCFA/ })).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Message au propriétaire' }), {
      target: { value: 'Mariage à Ouidah le 13.' },
    });
    expect(sessionStorage.getItem(`dohoun:reservation-message:${VEHICLE_ID}`)).toBe(
      'Mariage à Ouidah le 13.',
    );
    fireEvent.click(screen.getByRole('button', { name: /Envoyer la demande/ }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/compte/reservations/${BOOKING_ID}?envoyee=1`),
    );
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      vehicleId: VEHICLE_ID,
      startsOn: '2026-12-12',
      endsOn: '2026-12-18',
      withDriver: false,
      message: 'Mariage à Ouidah le 13.',
      expectedTotalAmount: 157_500,
    });
    expect(sessionStorage.length).toBe(0);
  });

  it('liste ce qui manque et bloque l’envoi, avec un retour vers la réservation', async () => {
    await renderWithUser(<BookingRequest />, {
      user: { phone: null, phoneVerified: false },
      replies: {
        'GET /api/v1/listings/*': { status: 200, body: listing() },
        'GET /api/v1/bookings/eligibility': {
          status: 200,
          body: {
            eligible: false,
            phoneVerified: false,
            identity: 'PENDING',
            driverLicense: 'NONE',
            missing: ['PHONE', 'IDENTITY', 'DRIVER_LICENSE'],
          },
        },
      },
    });

    expect(await screen.findByText('Numéro de téléphone vérifié')).toBeVisible();
    expect(screen.getByRole('button', { name: /Envoyer la demande/ })).toBeDisabled();
    // La vérification du numéro a ses propres formulaires : imbriqués dans celui de la demande, le
    // navigateur enverrait la page entière (perte des dates) au lieu du numéro.
    const phoneButton = screen.getByRole('button', { name: 'Recevoir un code par SMS' });
    expect(phoneButton.closest('form')?.parentElement?.closest('form')).toBeNull();
    expect(screen.getByText(/Vos pièces sont en cours d’examen/)).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Faire vérifier ma pièce d’identité' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Faire vérifier mon permis' })).toHaveAttribute(
      'href',
      `/compte/verification?suite=${encodeURIComponent(`/compte/reserver/${VEHICLE_ID}?debut=2026-12-12&fin=2026-12-18`)}#permis`,
    );
  });

  it('n’exige pas le permis pour une location avec chauffeur', async () => {
    navigation.search = new URLSearchParams('debut=2026-12-12&fin=2026-12-18&chauffeur=avec');
    const api = await renderWithUser(<BookingRequest />, {
      replies: {
        'GET /api/v1/listings/*': { status: 200, body: listing() },
        'GET /api/v1/bookings/eligibility': {
          status: 200,
          body: { ...eligible, driverLicense: null },
        },
      },
    });
    expect(await screen.findByText('Avec chauffeur')).toBeVisible();
    expect(screen.queryByText('Permis de conduire')).toBeNull();
    expect(api.calls.some((call) => call.path === '/api/v1/bookings/eligibility')).toBe(true);
  });

  it('retrouve le message saisi avant l’inscription', async () => {
    sessionStorage.setItem(`dohoun:reservation-message:${VEHICLE_ID}`, 'Arrivée vers 9 h.');
    await renderWithUser(<BookingRequest />, {
      replies: {
        'GET /api/v1/listings/*': { status: 200, body: listing() },
        'GET /api/v1/bookings/eligibility': { status: 200, body: eligible },
      },
    });
    expect(await screen.findByRole('textbox', { name: 'Message au propriétaire' })).toHaveValue(
      'Arrivée vers 9 h.',
    );
  });

  it('affiche le nouveau prix quand il a changé', async () => {
    await renderWithUser(<BookingRequest />, {
      replies: {
        'GET /api/v1/listings/*': [
          { status: 200, body: listing() },
          {
            status: 200,
            body: listing({
              quote: {
                ...listing().quote,
                totalAmount: 189_000,
                rentalAmount: 210_000,
                discountAmount: 21_000,
              },
            }),
          },
        ],
        'GET /api/v1/bookings/eligibility': { status: 200, body: eligible },
        'POST /api/v1/bookings': {
          status: 409,
          body: {
            statusCode: 409,
            error: 'Conflict',
            message: 'Le prix de ces dates a changé.',
            code: 'BOOKING_PRICE_CHANGED',
          },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Envoyer la demande/ }));
    expect(await screen.findByText(/Le prix de ces dates vient de changer/)).toBeVisible();
    expect(await screen.findByRole('button', { name: /189\s000 FCFA/ })).toBeEnabled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('prévient quand les dates ne sont plus libres', async () => {
    await renderWithUser(<BookingRequest />, {
      replies: {
        'GET /api/v1/listings/*': { status: 200, body: listing({ available: false }) },
        'GET /api/v1/bookings/eligibility': { status: 200, body: eligible },
      },
    });
    expect(await screen.findByText(/Ces dates ne sont plus libres/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Envoyer la demande/ })).toBeDisabled();
  });

  it('renvoie vers la fiche sans dates', async () => {
    navigation.search = new URLSearchParams();
    await renderWithUser(<BookingRequest />);
    expect(screen.getByText(/Choisissez vos dates sur la fiche/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Revenir à la fiche' })).toHaveAttribute(
      'href',
      `/vehicules/${VEHICLE_ID}`,
    );
  });
});
