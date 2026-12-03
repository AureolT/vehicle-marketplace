import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminDashboard, DisputeDossier, DisputeSummary } from '@/lib/admin';
import type { Dispute } from '@/lib/disputes';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { AdminNav } from '../admin-nav';
import { Dashboard } from '../dashboard';
import { DisputeDossierView } from './[id]/dispute-dossier';
import { DisputeQueue } from './dispute-queue';

const admin = { roles: ['ADMIN' as const] };
const DISPUTE_ID = '0196a0f8-0000-7000-8000-00000000d001';
const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const dashboard: AdminDashboard = {
  queues: {
    people: { count: 14, oldestAt: inHours(-6) },
    agencies: { count: 0, oldestAt: null },
    vehicles: { count: 9, oldestAt: inHours(-3) },
    disputes: { count: 3, oldestAt: inHours(-50), nextDecisionBy: inHours(-2), overdue: 1 },
    reviews: { count: 1, oldestAt: inHours(-20) },
    transfers: { count: 2, oldestAt: inHours(-5), waitingBalance: 0, waitingSince: null },
    setAsidePayments: { count: 0, oldestAt: null },
  },
  month: {
    from: '2026-11-30T23:00:00.000Z',
    confirmedBookings: 128,
    paidAmount: 21_400_000,
    commissionAmount: 2_100_000,
    publishedListings: 214,
    publishedByAgencies: 61,
  },
};

const summary = (overrides: Partial<DisputeSummary> = {}): DisputeSummary => ({
  id: DISPUTE_ID,
  reference: 'LIT-7Q2K9M',
  reason: 'DEPOSIT',
  status: 'IN_REVIEW',
  openedBy: 'RENTER',
  automatic: true,
  bookingId: BOOKING_ID,
  bookingReference: 'DOH-4K7P2Q',
  vehicle: 'Toyota Corolla',
  renter: 'Aïcha D.',
  owner: 'Koffi M.',
  contestedAmount: 40_000,
  respondBy: inHours(-30),
  decideBy: inHours(-2),
  overdue: true,
  createdAt: inHours(-80),
  closedAt: null,
  ...overrides,
});

const dispute = (overrides: Partial<Dispute> = {}): Dispute => ({
  id: DISPUTE_ID,
  reference: 'LIT-7Q2K9M',
  bookingId: BOOKING_ID,
  reason: 'DEPOSIT',
  status: 'IN_REVIEW',
  openedBy: 'RENTER',
  automatic: true,
  description: 'La rayure figurait déjà au départ.',
  contestedAmount: 40_000,
  respondBy: inHours(-30),
  decideBy: inHours(40),
  respondedAt: inHours(-60),
  reviewStartedAt: inHours(-60),
  withdrawnAt: null,
  createdAt: inHours(-80),
  canWrite: true,
  canWithdraw: false,
  decision: null,
  messages: [
    {
      id: '0196a0f8-0000-7000-8000-00000000e001',
      authorRole: 'RENTER',
      author: 'Aïcha D.',
      mine: false,
      body: 'La rayure figurait déjà au départ.',
      files: [],
      createdAt: inHours(-80),
    },
    {
      id: '0196a0f8-0000-7000-8000-00000000e002',
      authorRole: 'OWNER',
      author: 'Koffi M.',
      mine: false,
      body: 'Une seconde rayure est apparue sur la portière.',
      files: [],
      createdAt: inHours(-60),
    },
  ],
  ...overrides,
});

const dossier = (overrides: Partial<DisputeDossier> = {}): DisputeDossier => ({
  dispute: dispute(),
  booking: {
    id: BOOKING_ID,
    reference: 'DOH-4K7P2Q',
    status: 'COMPLETED',
    vehicle: 'Toyota Corolla',
    startsOn: '2026-12-12',
    endsOn: '2026-12-18',
    days: 7,
    withDriver: false,
    totalAmount: 175_000,
    depositAmount: 100_000,
    commissionRateBps: 1000,
    startedAt: '2026-12-12T08:00:00.000Z',
    completedAt: '2026-12-19T08:00:00.000Z',
    renter: {
      id: '0196a0f8-0000-7000-8000-00000000u001',
      name: 'Aïcha Dossou',
      email: 'aicha@example.com',
      phone: '+2290197000000',
    },
    owner: {
      name: 'Koffi Mensah',
      agency: false,
      profileId: '0196a0f8-0000-7000-8000-0000000p0001',
    },
  },
  contract: { templateVersion: 1, sha256: 'a'.repeat(64), createdAt: '2026-12-10T10:00:00.000Z' },
  inspections: [
    {
      kind: 'RETURN',
      status: 'CONTESTED',
      odometerKm: 48_210,
      fuelLevel: 'HALF',
      cleanliness: 'CLEAN',
      notes: null,
      submittedAt: '2026-12-19T08:30:00.000Z',
      answeredAt: '2026-12-19T10:00:00.000Z',
      retentionAmount: 40_000,
      retentionReason: 'DAMAGE',
      retentionComment: 'Rayure portière',
      renterComment: 'Déjà présente au départ',
      photos: [
        {
          kind: 'BACK',
          url: 'https://storage.example/back.jpg',
          takenAt: '2026-12-19T08:20:00.000Z',
        },
      ],
      damages: [],
    },
  ],
  payments: [
    {
      id: '0196a0f8-0000-7000-8000-0000000a0001',
      status: 'SUCCEEDED',
      method: 'MOBILE_MONEY',
      amount: 275_000,
      applied: true,
      completedAt: '2026-12-10T10:00:00.000Z',
    },
  ],
  transfers: [
    {
      id: '0196a0f8-0000-7000-8000-0000000t0001',
      kind: 'REFUND',
      reason: 'DEPOSIT_RETURN',
      status: 'SUCCEEDED',
      waitingFor: null,
      amount: 60_000,
      grossAmount: 60_000,
      createdAt: '2026-12-19T10:00:00.000Z',
    },
  ],
  history: [
    { fromStatus: null, toStatus: 'PENDING', createdAt: '2026-12-09T10:00:00.000Z' },
    { fromStatus: 'IN_PROGRESS', toStatus: 'COMPLETED', createdAt: '2026-12-19T08:00:00.000Z' },
  ],
  limits: {
    noShow: false,
    depositHeld: 40_000,
    maxRenterRefund: 175_000,
    heldPayoutAmount: 0,
    suggested: { depositToOwnerAmount: 0, renterRefundAmount: 0 },
  },
  ...overrides,
});

describe('Administration : tableau de bord', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('montre les files de travail et les chiffres du mois', async () => {
    await renderWithUser(<Dashboard />, {
      user: admin,
      replies: { 'GET /api/v1/admin/dashboard': { status: 200, body: dashboard } },
    });
    expect(await screen.findByRole('heading', { name: 'Décembre 2026' })).toBeVisible();
    expect(screen.getByText('Réservations confirmées').nextSibling).toHaveTextContent('128');
    expect(screen.getByText('dont 61 d’agences')).toBeVisible();

    const queues = within(screen.getByRole('list', { name: 'Files de travail' }));
    const disputes = queues.getByRole('link', { name: /Litiges ouverts/ });
    expect(disputes).toHaveAttribute('href', '/compte/administration/litiges');
    expect(disputes).toHaveTextContent('1 décision en retard');
    expect(queues.getByRole('link', { name: /Identités et permis/ })).toHaveTextContent(
      'Le plus ancien en attente depuis 6 h',
    );
    expect(queues.getByText('Virements à corriger')).toBeVisible();
    expect(queues.getByRole('link', { name: /Agences à vérifier/ })).toHaveTextContent(
      'Rien à traiter',
    );
  });

  it('signale l’échec du chargement', async () => {
    await renderWithUser(<Dashboard />, {
      user: admin,
      replies: { 'GET /api/v1/admin/dashboard': { status: 500, body: { message: 'Erreur' } } },
    });
    expect(await screen.findByText(/Impossible de charger le tableau de bord/)).toBeVisible();
  });

  it('met en avant la rubrique ouverte', async () => {
    navigation.pathname = '/compte/administration/litiges/abc';
    await renderWithUser(<AdminNav />, { user: admin });
    expect(screen.getByRole('link', { name: 'Litiges' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).not.toHaveAttribute(
      'aria-current',
    );
  });
});

describe('Administration : litiges', () => {
  beforeEach(() => {
    navigation.params = { id: DISPUTE_ID };
  });
  afterEach(() => vi.unstubAllGlobals());

  it('liste la file, les retards en tête, puis les litiges clos', async () => {
    const api = await renderWithUser(<DisputeQueue />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/disputes': [
          { status: 200, body: { data: [summary()], page: 1, pageSize: 20, total: 1 } },
          {
            status: 200,
            body: {
              data: [
                summary({
                  status: 'RESOLVED',
                  overdue: false,
                  closedAt: '2026-12-20T10:00:00.000Z',
                }),
              ],
              page: 1,
              pageSize: 20,
              total: 1,
            },
          },
        ],
      },
    });
    const row = await screen.findByRole('link', { name: /LIT-7Q2K9M/ });
    expect(row).toHaveAttribute('href', `/compte/administration/litiges/${DISPUTE_ID}`);
    expect(row).toHaveTextContent('Désaccord sur la caution');
    expect(row).toHaveTextContent('40 000 FCFA contestés');
    expect(within(row).getByText(/Décision en retard/)).toBeVisible();

    fireEvent.click(screen.getByRole('tab', { name: 'Clos' }));
    expect(await screen.findByText(/Tranché le/)).toBeVisible();
    const queries = api.calls.filter((call) => call.path === '/api/v1/admin/disputes');
    expect(queries).toHaveLength(2);
  });

  it('montre le dossier : faits, échanges avec les rôles, états des lieux et argent', async () => {
    await renderWithUser(<DisputeDossierView />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/disputes/${DISPUTE_ID}`]: { status: 200, body: dossier() },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Litige LIT-7Q2K9M' })).toBeVisible();
    expect(screen.getByText('Ouvert par').nextSibling).toHaveTextContent(
      'Aïcha Dossou (locataire)',
    );
    expect(screen.getByText('Prix et caution').nextSibling).toHaveTextContent('commission 10 %');
    expect(screen.getByRole('link', { name: 'Koffi Mensah' })).toHaveAttribute(
      'href',
      '/proprietaires/0196a0f8-0000-7000-8000-0000000p0001',
    );
    const messages = within(screen.getByRole('list', { name: 'Échanges' }));
    expect(messages.getByText('(loueur)')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Retour · Retenue contestée' })).toBeVisible();
    expect(screen.getByText('Retenue demandée').nextSibling).toHaveTextContent(
      '40 000 FCFA · Dégât · « Rayure portière »',
    );
    expect(screen.getByRole('img', { name: /Arrière/ })).toHaveAttribute(
      'src',
      'https://storage.example/back.jpg',
    );
    expect(
      within(screen.getByRole('list', { name: 'Virements' })).getByText(/Caution rendue/),
    ).toBeVisible();
  });

  it('calcule les montants avant d’enregistrer la décision', async () => {
    const resolved = dossier({
      dispute: dispute({
        status: 'RESOLVED',
        canWrite: false,
        decision: {
          text: 'La seconde rayure est retenue.',
          depositToOwnerAmount: 25_000,
          depositToRenterAmount: 15_000,
          renterRefundAmount: 0,
          commissionRefundAmount: 0,
          payoutReductionAmount: 0,
          ownerDebtAmount: 0,
          ownerPayoutAmount: 0,
          resolvedAt: '2026-12-21T10:00:00.000Z',
        },
      }),
    });
    const api = await renderWithUser(<DisputeDossierView />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/disputes/${DISPUTE_ID}`]: { status: 200, body: dossier() },
        [`POST /api/v1/admin/disputes/${DISPUTE_ID}/preview`]: {
          status: 200,
          body: {
            depositToOwnerAmount: 25_000,
            depositToRenterAmount: 15_000,
            renterRefundAmount: 0,
            commissionRefundAmount: 0,
            payoutReductionAmount: 0,
            ownerDebtAmount: 0,
            ownerPayoutAmount: 0,
          },
        },
        [`POST /api/v1/admin/disputes/${DISPUTE_ID}/decision`]: { status: 200, body: resolved },
      },
    });

    const deposit = await screen.findByLabelText('Part de la caution versée au loueur (FCFA)');
    expect(screen.getByRole('button', { name: 'Enregistrer la décision' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Retenue demandée accordée' }));
    expect(deposit).toHaveValue('40000');
    fireEvent.change(deposit, { target: { value: '50 000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculer les montants' }));
    expect(await screen.findByText('40 000 FCFA au plus.')).toBeVisible();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    fireEvent.change(deposit, { target: { value: '25 000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculer les montants' }));
    const amounts = within(await screen.findByRole('group', { name: 'Montants' }));
    expect(amounts.getByText('Caution rendue au locataire').nextSibling).toHaveTextContent(
      '15 000 FCFA',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));
    expect(await screen.findByText('Expliquez la décision aux deux parties.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Explication, lue par les deux parties'), {
      target: { value: 'La seconde rayure est retenue.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));

    expect(await screen.findByRole('heading', { name: 'Décision de Dohoun' })).toBeVisible();
    expect(screen.getByText('Décision enregistrée.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Enregistrer la décision' })).toBeNull();
    const decided = api.calls.find((call) => call.path.endsWith('/decision'));
    expect(decided?.body).toEqual({
      depositToOwnerAmount: 25_000,
      renterRefundAmount: 0,
      decision: 'La seconde rayure est retenue.',
    });
  });

  it('propose la règle de l’annulation tardive pour un locataire absent', async () => {
    await renderWithUser(<DisputeDossierView />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/disputes/${DISPUTE_ID}`]: {
          status: 200,
          body: dossier({
            dispute: dispute({
              reason: 'RENTER_NO_SHOW',
              openedBy: 'OWNER',
              automatic: false,
              contestedAmount: 0,
            }),
            limits: {
              noShow: true,
              depositHeld: 100_000,
              maxRenterRefund: 175_000,
              heldPayoutAmount: 0,
              suggested: { depositToOwnerAmount: 0, renterRefundAmount: 87_500 },
            },
          }),
        },
      },
    });
    expect(await screen.findByText(/Locataire absent : la réservation sera annulée/)).toBeVisible();
    expect(screen.getByLabelText('Remboursement au locataire sur le prix (FCFA)')).toHaveValue(
      '87500',
    );
    expect(screen.getByRole('button', { name: 'Règle de l’annulation tardive' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retenue demandée accordée' })).toBeNull();
  });

  it('recharge le dossier quand le litige est déjà clos', async () => {
    const api = await renderWithUser(<DisputeDossierView />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/disputes/${DISPUTE_ID}`]: [
          { status: 200, body: dossier() },
          {
            status: 200,
            body: dossier({ dispute: dispute({ status: 'WITHDRAWN', canWrite: false }) }),
          },
        ],
        [`POST /api/v1/admin/disputes/${DISPUTE_ID}/preview`]: {
          status: 200,
          body: {
            depositToOwnerAmount: 0,
            depositToRenterAmount: 40_000,
            renterRefundAmount: 0,
            commissionRefundAmount: 0,
            payoutReductionAmount: 0,
            ownerDebtAmount: 0,
            ownerPayoutAmount: 0,
          },
        },
        [`POST /api/v1/admin/disputes/${DISPUTE_ID}/decision`]: {
          status: 409,
          body: { statusCode: 409, message: 'Ce litige est clos.', code: 'DISPUTE_CLOSED' },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Calculer les montants' }));
    await screen.findByRole('group', { name: 'Montants' });
    fireEvent.change(screen.getByLabelText('Explication, lue par les deux parties'), {
      target: { value: 'Caution rendue.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la décision' }));
    expect(await screen.findByText('Ce litige est déjà clos.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Enregistrer la décision' })).toBeNull(),
    );
    expect(
      api.calls.filter((call) => call.path === `/api/v1/admin/disputes/${DISPUTE_ID}`),
    ).toHaveLength(2);
  });
});
