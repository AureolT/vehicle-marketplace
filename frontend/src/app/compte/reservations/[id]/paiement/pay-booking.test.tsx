import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RefundsCard } from '@/components/payments/refunds-card';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { PayBooking, POLL_MS } from './pay-booking';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const PAYMENT_ID = '0196a0f8-0000-7000-8000-00000000c001';
const OPTIONS_PATH = `GET /api/v1/bookings/mine/${BOOKING_ID}/payment`;
const START_PATH = `POST /api/v1/bookings/mine/${BOOKING_ID}/payments`;
const STATUS_PATH = `GET /api/v1/bookings/mine/${BOOKING_ID}/payments/${PAYMENT_ID}`;

const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

const payment = (overrides: Record<string, unknown> = {}) => ({
  id: PAYMENT_ID,
  method: 'MOBILE_MONEY',
  network: 'MTN',
  phone: '+229 01 97 •• •• 00',
  status: 'PENDING',
  amount: 257_500,
  feeAmount: 0,
  failure: null,
  paymentUrl: null,
  outcome: null,
  createdAt: '2026-12-03T09:00:00.000Z',
  completedAt: null,
  ...overrides,
});

const options = (overrides: Record<string, unknown> = {}) => ({
  payable: true,
  problem: null,
  bookingStatus: 'ACCEPTED',
  payBy: inHours(5),
  rentalAmount: 157_500,
  depositAmount: 100_000,
  mobileMoney: { available: true, amount: 257_500, feeAmount: 0, maxAmount: 2_000_000 },
  card: { available: true, amount: 257_500, feeRateBps: { min: 350, max: 390 } },
  defaultPhone: '+2290197000000',
  current: null,
  ...overrides,
});

describe('Paiement d’une réservation', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('paie par Mobile Money puis confirme la réservation dès la validation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    navigation.params = { id: BOOKING_ID };
    const { calls } = await renderWithUser(<PayBooking />, {
      replies: {
        [OPTIONS_PATH]: { status: 200, body: options() },
        [START_PATH]: { status: 201, body: payment() },
        [STATUS_PATH]: {
          status: 200,
          body: payment({ status: 'SUCCEEDED', outcome: 'CONFIRMED' }),
        },
      },
    });

    expect(await screen.findByRole('heading', { name: 'Paiement' })).toBeVisible();
    expect(screen.getByText(/Prix de la location/)).toBeVisible();
    expect(screen.getByText(/En payant, vous acceptez le contrat de location/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir le projet de contrat' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}/contrat`,
    );
    expect(screen.getByLabelText(/^Numéro Mobile Money/)).toHaveValue('0197000000');
    fireEvent.click(screen.getByRole('radio', { name: /Moov Money/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Payer 257\s500 FCFA$/ }));

    expect(
      await screen.findByRole('heading', { name: 'Confirmez sur votre téléphone' }),
    ).toBeVisible();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({
      method: 'MOBILE_MONEY',
      network: 'MOOV',
      phone: '+2290197000000',
    });

    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(await screen.findByRole('heading', { name: 'Réservation confirmée' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir ma réservation' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}`,
    );
  });

  it('explique l’échec de la dernière tentative et laisse réessayer', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<PayBooking />, {
      replies: {
        [OPTIONS_PATH]: {
          status: 200,
          body: options({
            current: payment({
              status: 'FAILED',
              failure: 'Solde insuffisant ou plafond atteint sur le compte qui paie.',
            }),
          }),
        },
      },
    });
    expect(await screen.findByText(/Solde insuffisant ou plafond atteint/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Payer/ })).toBeEnabled();
  });

  it('annonce les frais de carte ajoutés par FeexPay', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<PayBooking />, {
      replies: { [OPTIONS_PATH]: { status: 200, body: options() } },
    });
    fireEvent.click(await screen.findByRole('radio', { name: /Carte bancaire/ }));
    expect(screen.getByText(/3,5 à 3,9 %/)).toBeVisible();
    expect(screen.queryByLabelText(/^Numéro Mobile Money/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /par carte/ })).toBeVisible();
  });

  it('affiche le refus de l’API sans quitter le formulaire', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<PayBooking />, {
      replies: {
        [OPTIONS_PATH]: { status: 200, body: options() },
        [START_PATH]: {
          status: 409,
          body: { statusCode: 409, message: 'Le délai de paiement est passé.' },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Payer/ }));
    expect(await screen.findByText('Le délai de paiement est passé.')).toBeVisible();
  });

  it('dit pourquoi la réservation ne peut plus être payée', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<PayBooking />, {
      replies: {
        [OPTIONS_PATH]: {
          status: 200,
          body: options({ payable: false, problem: 'Le délai de paiement est passé.' }),
        },
      },
    });
    expect(await screen.findByText('Le délai de paiement est passé.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Payer/ })).not.toBeInTheDocument();
  });
});

describe('Remboursement', () => {
  afterEach(() => vi.unstubAllGlobals());

  const refund = (overrides: Record<string, unknown> = {}) => ({
    id: '0196a0f8-0000-7000-8000-00000000d001',
    reason: 'CANCELLATION',
    status: 'WAITING',
    amount: 257_500,
    part: 1,
    network: null,
    phone: '+229 01 97 •• •• 00',
    waitingFor: 'RENTER_NETWORK',
    failure: null,
    createdAt: '2026-12-03T09:00:00.000Z',
    completedAt: null,
    ...overrides,
  });

  it('fait choisir le réseau du numéro vérifié après un paiement par carte', async () => {
    const { calls } = await renderWithUser(<RefundsCard bookingId={BOOKING_ID} />, {
      replies: {
        [`GET /api/v1/bookings/mine/${BOOKING_ID}/refunds`]: { status: 200, body: [refund()] },
        [`POST /api/v1/bookings/mine/${BOOKING_ID}/refunds/network`]: {
          status: 200,
          body: [refund({ status: 'READY', network: 'CELTIIS', waitingFor: null })],
        },
      },
    });
    expect(
      await screen.findByText('Réseau à choisir', { selector: 'span:not(.text-secondary)' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: 'Celtiis Cash' }));
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir mon remboursement' }));
    await waitFor(() => expect(screen.getByText(/le remboursement repart/)).toBeVisible());
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ network: 'CELTIIS' });
    expect(screen.getByText('À envoyer')).toBeVisible();
  });
});
