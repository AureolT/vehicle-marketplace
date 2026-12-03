import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminMoney, AdminReview } from '@/lib/admin';
import { renderWithUser } from '@/test/render-with-user';
import { ReviewModeration } from '../avis/review-moderation';
import { MoneyOverview } from './money-overview';

const admin = { roles: ['ADMIN' as const] };
const REVIEW_ID = '0196a0f8-0000-7000-8000-00000000a001';
const TRANSFER_ID = '0196a0f8-0000-7000-8000-0000000t0001';
const PAYMENT_ID = '0196a0f8-0000-7000-8000-0000000a0001';
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const review = (overrides: Partial<AdminReview> = {}): AdminReview => ({
  id: REVIEW_ID,
  side: 'RENTER',
  author: 'Serge Tossou',
  subject: 'Koffi M.',
  rating: 2,
  vehicleRating: 2,
  punctualityRating: 1,
  communicationRating: 2,
  comment: 'Propriétaire injoignable au 0196000000, j’ai attendu 40 minutes.',
  moderatedComment: null,
  publishedAt: ago(48),
  hiddenAt: null,
  booking: {
    id: '0196a0f8-0000-7000-8000-00000000b001',
    reference: 'DOH-4K7P2Q',
    vehicle: 'Toyota RAV4',
    startsOn: '2026-11-12',
    endsOn: '2026-11-15',
    disputes: [
      { id: '0196a0f8-0000-7000-8000-00000000d001', reference: 'LIT-7Q2K9M', status: 'RESOLVED' },
    ],
  },
  reports: [
    {
      id: '0196a0f8-0000-7000-8000-00000000r001',
      reason: 'PERSONAL_DATA',
      reasonLabel: 'Données personnelles',
      comment: 'Mon numéro est affiché.',
      reporter: 'Koffi M.',
      createdAt: ago(20),
      resolvedAt: null,
    },
  ],
  openReports: 1,
  ...overrides,
});

const page = (data: AdminReview[]) => ({
  status: 200,
  body: { data, page: 1, pageSize: 20, total: data.length },
});

const transfer = {
  id: TRANSFER_ID,
  kind: 'PAYOUT' as const,
  reason: 'DEPARTURE',
  status: 'ACTION_REQUIRED' as const,
  waitingFor: null,
  bookingId: '0196a0f8-0000-7000-8000-00000000b001',
  bookingReference: 'DOH-9QK1Z2',
  recipient: 'Houénou Auto',
  amount: 144_000,
  network: 'MOOV' as const,
  phone: '+229 01 55 •• •• 08',
  failureReason: 'INVALID_ACCOUNT',
  failure: 'Numéro refusé par l’opérateur',
  attempts: 2,
  nextAttemptAt: null,
  createdAt: ago(5),
  updatedAt: ago(1),
};

const money = (overrides: Partial<AdminMoney> = {}): AdminMoney => ({
  today: { paidAmount: 2_800_000, paidCount: 37, queued: 4, failed: 2, debtors: 1 },
  actionRequired: [
    { ...transfer, retryable: true, blockedBy: null },
    {
      ...transfer,
      id: '0196a0f8-0000-7000-8000-0000000t0002',
      kind: 'REFUND',
      reason: 'CANCELLATION',
      recipient: 'Mireille D.',
      amount: 40_500,
      network: null,
      phone: null,
      failure: null,
      waitingFor: null,
      retryable: false,
      blockedBy: 'Le locataire doit d’abord choisir le réseau de son numéro depuis la réservation.',
    },
  ],
  waiting: [
    {
      network: 'MTN',
      count: 1,
      totalAmount: 90_000,
      oldestAt: ago(3),
      transfers: [
        {
          ...transfer,
          id: '0196a0f8-0000-7000-8000-0000000t0003',
          status: 'READY',
          waitingFor: 'PLATFORM_BALANCE',
          network: 'MTN',
          recipient: 'Aristide K.',
          amount: 90_000,
        },
      ],
    },
  ],
  setAsidePayments: [
    {
      id: PAYMENT_ID,
      bookingId: '0196a0f8-0000-7000-8000-00000000b002',
      bookingReference: 'DOH-7HJ2K4',
      renter: 'Aïcha D.',
      method: 'MOBILE_MONEY',
      network: 'MTN',
      phone: '+229 01 97 •• •• 00',
      expectedAmount: 275_000,
      receivedAmount: 27_500,
      receivedCurrency: 'XOF',
      receivedAt: ago(2),
      refunded: false,
      refundStatus: null,
    },
  ],
  debts: [
    {
      ownerUserId: '0196a0f8-0000-7000-8000-00000000u002',
      agencyId: null,
      name: 'Aristide K.',
      debtAmount: 25_000,
      settledAmount: 10_000,
      remainingAmount: 15_000,
    },
  ],
  ...overrides,
});

describe('Administration : avis signalés', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('retire un passage exact du commentaire, puis l’avis sort de la file', async () => {
    const api = await renderWithUser(<ReviewModeration />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/reviews': [page([review()]), page([])],
        [`POST /api/v1/admin/reviews/${REVIEW_ID}/moderation`]: {
          status: 200,
          body: review({ openReports: 0 }),
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Serge Tossou sur Koffi M.' })).toBeVisible();
    const reports = within(screen.getByRole('list', { name: 'Signalements' }));
    expect(reports.getByText('Données personnelles')).toBeVisible();
    expect(reports.getByText('« Mon numéro est affiché. »')).toBeVisible();
    expect(screen.getByRole('link', { name: 'LIT-7Q2K9M' })).toHaveAttribute(
      'href',
      '/compte/administration/litiges/0196a0f8-0000-7000-8000-00000000d001',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(await screen.findByText('Choisissez une décision.')).toBeVisible();

    fireEvent.click(screen.getByLabelText(/Retirer un passage/));
    fireEvent.change(screen.getByLabelText('Passage à retirer'), {
      target: { value: 'au 0196000001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(await screen.findByText(/Copiez le passage exact/)).toBeVisible();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    fireEvent.change(screen.getByLabelText('Passage à retirer'), {
      target: { value: 'au 0196000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Appliquer' }));
    expect(await screen.findByText('Aucun signalement à traiter.')).toBeVisible();
    expect(screen.getByText('Passage retiré.')).toBeVisible();
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      action: 'MASK_PASSAGE',
      passage: 'au 0196000000',
    });
  });

  it('montre les avis masqués et les rétablit avec un motif', async () => {
    const hidden = review({
      hiddenAt: ago(30),
      moderatedComment: 'Propriétaire injoignable [passage retiré par la modération].',
      reports: [{ ...review().reports[0]!, resolvedAt: ago(30) }],
      openReports: 0,
    });
    const api = await renderWithUser(<ReviewModeration />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/reviews': [page([]), page([hidden]), page([])],
        [`POST /api/v1/admin/reviews/${REVIEW_ID}/restore`]: { status: 200, body: review() },
      },
    });
    expect(await screen.findByText('Aucun signalement à traiter.')).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Masqués' }));
    expect(await screen.findByText(/Masqué le/)).toBeVisible();
    expect(screen.getByText(/\[passage retiré par la modération\]/)).toBeVisible();
    expect(screen.getByText('Commentaire d’origine')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Rétablir l’avis' }));
    expect(await screen.findByText('Indiquez pourquoi l’avis est rétabli.')).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Motif du rétablissement/), {
      target: { value: 'Signalement abusif, l’avis respecte les règles.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir l’avis' }));
    expect(await screen.findByText('Aucun avis masqué.')).toBeVisible();
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      reason: 'Signalement abusif, l’avis respecte les règles.',
    });
    expect(
      api.calls.filter((call) => call.path === '/api/v1/admin/reviews').map((call) => call.method),
    ).toHaveLength(3);
  });
});

describe('Administration : argent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('montre les virements à corriger, en attente de solde, mis de côté et les dettes', async () => {
    await renderWithUser(<MoneyOverview />, {
      user: admin,
      replies: { 'GET /api/v1/admin/money': { status: 200, body: money() } },
    });
    expect(await screen.findByText('Reçu aujourd’hui')).toBeVisible();
    expect(screen.getByText('37 paiements')).toBeVisible();

    const failed = within(screen.getByRole('list', { name: 'Virements à corriger' }));
    expect(failed.getByText('Houénou Auto · 144 000 FCFA')).toBeVisible();
    expect(failed.getByText('Numéro refusé par l’opérateur')).toBeVisible();
    expect(failed.getByText(/Moov Money · \+229 01 55 •• •• 08/)).toBeVisible();
    expect(failed.getAllByRole('button', { name: 'Relancer' })).toHaveLength(1);
    expect(failed.getByText(/doit d’abord choisir le réseau/)).toBeVisible();

    const waiting = within(screen.getByRole('list', { name: 'En attente de solde' }));
    expect(waiting.getByText('Solde nécessaire : 90 000 FCFA')).toBeVisible();

    const debts = within(screen.getByRole('list', { name: 'Soldes négatifs' }));
    expect(debts.getByText('− 15 000 FCFA')).toBeVisible();
  });

  it('relance un virement, puis ceux d’un réseau après une recharge', async () => {
    const api = await renderWithUser(<MoneyOverview />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/money': { status: 200, body: money() },
        [`POST /api/v1/admin/transfers/${TRANSFER_ID}/retry`]: {
          status: 200,
          body: { ...transfer, status: 'READY' },
        },
        'POST /api/v1/admin/transfers/retry-waiting': {
          status: 200,
          body: { network: 'MTN', retried: 1 },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Relancer' }));
    expect(await screen.findByText('Virement à Houénou Auto relancé.')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Solde rechargé : relancer' }));
    expect(await screen.findByText('1 virement MTN Mobile Money relancé.')).toBeVisible();
    expect(api.calls.find((call) => call.path.endsWith('/retry-waiting'))?.body).toEqual({
      network: 'MTN',
    });
    expect(api.calls.filter((call) => call.path === '/api/v1/admin/money')).toHaveLength(3);
  });

  it('fait confirmer le remboursement d’un paiement mis de côté', async () => {
    const api = await renderWithUser(<MoneyOverview />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/money': [
          { status: 200, body: money() },
          {
            status: 200,
            body: money({
              setAsidePayments: [
                { ...money().setAsidePayments[0]!, refunded: true, refundStatus: 'READY' },
              ],
            }),
          },
        ],
        [`POST /api/v1/admin/payments/${PAYMENT_ID}/refund`]: {
          status: 201,
          body: { paymentId: PAYMENT_ID, amount: 27_500, transferIds: [] },
        },
      },
    });
    expect(
      await screen.findByText(/Aïcha D\. · reçu 27\s500 XOF, attendu 275\s000\sFCFA/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Rembourser' }));
    expect(screen.getByText(/Rendre les 27\s500 XOF reçus à Aïcha D\./)).toBeVisible();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le remboursement' }));
    expect(await screen.findByText('Remboursement à envoyer.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Rembourser' })).toBeNull();
  });

  it('affiche le refus d’une relance', async () => {
    await renderWithUser(<MoneyOverview />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/money': { status: 200, body: money() },
        [`POST /api/v1/admin/transfers/${TRANSFER_ID}/retry`]: {
          status: 409,
          body: {
            statusCode: 409,
            message: 'Le bénéficiaire doit d’abord corriger son compte de versement.',
          },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Relancer' }));
    expect(
      await screen.findByText('Le bénéficiaire doit d’abord corriger son compte de versement.'),
    ).toBeVisible();
  });
});
