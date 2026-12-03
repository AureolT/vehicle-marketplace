import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Dispute } from '@/lib/disputes';
import { navigation } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { renderWithUser } from '@/test/render-with-user';
import { AttachmentPicker } from './attachment-picker';
import { DisputeCenter } from './dispute-center';
import { DisputesCard } from './disputes-card';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const DISPUTE_ID = '0196a0f8-0000-7000-8000-00000000d001';
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const trip = {
  status: 200,
  body: { vehicle: { make: 'Toyota', model: 'RAV4' }, reference: 'DOH-4K7P2Q' },
};

const message = (overrides: Record<string, unknown> = {}) => ({
  id: '0196a0f8-0000-7000-8000-00000000e001',
  authorRole: 'RENTER',
  author: 'Aïcha D.',
  mine: true,
  body: 'La climatisation ne fonctionne pas depuis le départ.',
  files: [],
  createdAt: '2026-12-14T09:00:00.000Z',
  ...overrides,
});

const dispute = (overrides: Partial<Dispute> = {}): Dispute => ({
  id: DISPUTE_ID,
  reference: 'LIT-7Q2K9M',
  bookingId: BOOKING_ID,
  reason: 'VEHICLE_PROBLEM',
  status: 'OPEN',
  openedBy: 'RENTER',
  automatic: false,
  description: 'La climatisation ne fonctionne pas depuis le départ.',
  contestedAmount: 0,
  respondBy: inHours(40),
  decideBy: inHours(110),
  respondedAt: null,
  reviewStartedAt: null,
  withdrawnAt: null,
  createdAt: '2026-12-14T09:00:00.000Z',
  canWrite: true,
  canWithdraw: true,
  decision: null,
  messages: [message() as Dispute['messages'][number]],
  ...overrides,
});

const disputes = (
  list: Dispute[],
  reasons: string[] = [],
  refusal: string | null = 'Un litige est déjà ouvert sur cette réservation.',
) => ({
  status: 200,
  body: { canOpen: { reasons, refusal: reasons.length ? null : refusal }, disputes: list },
});

describe('Litiges', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ouvre un litige côté locataire, avec un motif et une description', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<DisputeCenter audience="renter" />, {
      replies: {
        'GET /api/v1/bookings/mine/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: [
          disputes([], ['VEHICLE_PROBLEM', 'LATE_RETURN', 'OTHER']),
          disputes([dispute()]),
        ],
        [`POST /api/v1/bookings/${BOOKING_ID}/disputes`]: { status: 201, body: dispute() },
      },
    });

    expect(await screen.findByRole('heading', { name: 'Signaler un problème' })).toBeVisible();
    expect(await screen.findByText('Toyota RAV4 · réservation DOH-4K7P2Q')).toBeVisible();
    expect(screen.getByText(/appelez d’abord les secours/)).toBeVisible();
    expect(screen.queryByLabelText('Locataire absent au départ')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le litige' }));
    expect(await screen.findByText('Choisissez un motif.')).toBeVisible();
    expect(screen.getByText('Décrivez la situation.')).toBeVisible();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByLabelText(/Véhicule non conforme ou en panne/));
    fireEvent.change(screen.getByLabelText('Décrivez la situation'), {
      target: { value: 'La climatisation ne fonctionne pas depuis le départ.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le litige' }));

    expect(await screen.findByRole('heading', { name: 'Litige LIT-7Q2K9M' })).toBeVisible();
    const sent = api.calls.find((call) => call.method === 'POST');
    expect(String(sent?.body)).toContain('VEHICLE_PROBLEM');
    expect(String(sent?.body)).toContain('La climatisation ne fonctionne pas depuis le départ.');
    expect(screen.getByText('Litige LIT-7Q2K9M ouvert.')).toBeVisible();
    expect(screen.getByText('En attente de réponse')).toBeVisible();
    expect(screen.getByText(/Attendue avant le/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ouvrir le litige' })).toBeNull();
  });

  it('propose au loueur de signaler un locataire absent, sans autre motif', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<DisputeCenter audience="manager" />, {
      replies: {
        'GET /api/v1/bookings/received/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes([], ['RENTER_NO_SHOW']),
      },
    });
    const choice = await screen.findByLabelText(/Locataire absent au départ/);
    expect(choice).toBeChecked();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByText(/appelez d’abord les secours/)).toBeNull();
  });

  it('dit pourquoi aucun litige ne peut être ouvert', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<DisputeCenter audience="renter" />, {
      replies: {
        'GET /api/v1/bookings/mine/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes(
          [],
          [],
          'Un litige s’ouvre jusqu’à 7 jours après la fin de la location.',
        ),
      },
    });
    expect(
      await screen.findByText('Un litige s’ouvre jusqu’à 7 jours après la fin de la location.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ouvrir le litige' })).toBeNull();
  });

  it('fait répondre le loueur au litige ouvert par le locataire', async () => {
    navigation.params = { id: BOOKING_ID };
    const opened = dispute({
      canWithdraw: false,
      messages: [message({ mine: false }) as Dispute['messages'][number]],
    });
    const answered = dispute({
      status: 'IN_REVIEW',
      canWithdraw: false,
      respondedAt: '2026-12-14T15:00:00.000Z',
      reviewStartedAt: '2026-12-14T15:00:00.000Z',
      messages: [
        ...opened.messages,
        message({
          id: '0196a0f8-0000-7000-8000-00000000e002',
          authorRole: 'OWNER',
          author: 'Koffi M.',
          body: 'Elle fonctionnait à la remise des clés.',
          createdAt: '2026-12-14T15:00:00.000Z',
          files: [
            {
              id: '0196a0f8-0000-7000-8000-00000000f001',
              contentType: 'image/jpeg',
              url: 'https://storage.example/photo.jpg',
            },
          ],
        }) as Dispute['messages'][number],
      ],
    });
    const api = await renderWithUser(<DisputeCenter audience="manager" />, {
      replies: {
        'GET /api/v1/bookings/received/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes([opened]),
        [`POST /api/v1/disputes/${DISPUTE_ID}/messages`]: { status: 201, body: answered },
      },
    });

    expect(await screen.findByText(/Répondez avant le/)).toBeVisible();
    expect(screen.getByText('Aïcha D.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retirer le litige' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Écrivez votre message.')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Ajouter un message'), {
      target: { value: 'Elle fonctionnait à la remise des clés.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }));

    expect(await screen.findByText('Elle fonctionnait à la remise des clés.')).toBeVisible();
    expect(screen.getByText('En cours d’analyse')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Photo 1' })).toHaveAttribute(
      'href',
      'https://storage.example/photo.jpg',
    );
    expect(screen.queryByText(/Répondez avant le/)).toBeNull();
    const sent = api.calls.find((call) => call.method === 'POST');
    expect(sent?.path).toBe(`/api/v1/disputes/${DISPUTE_ID}/messages`);
    expect(String(sent?.body)).toContain('Elle fonctionnait à la remise des clés.');
  });

  it('fait confirmer le retrait d’une retenue contestée', async () => {
    navigation.params = { id: BOOKING_ID };
    const contested = dispute({ reason: 'DEPOSIT', automatic: true, contestedAmount: 40_000 });
    const api = await renderWithUser(<DisputeCenter audience="renter" />, {
      replies: {
        'GET /api/v1/bookings/mine/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes([contested]),
        [`POST /api/v1/disputes/${DISPUTE_ID}/withdraw`]: {
          status: 200,
          body: {
            ...contested,
            status: 'WITHDRAWN',
            withdrawnAt: '2026-12-15T10:00:00.000Z',
            canWrite: false,
            canWithdraw: false,
          },
        },
      },
    });

    expect(await screen.findByText(/ouvert par la contestation de la retenue/)).toBeVisible();
    expect(screen.getByText(/Montant contesté : 40\s000\sFCFA/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le litige' }));
    expect(screen.getByText(/vous acceptez la retenue de 40\s000\sFCFA/)).toBeVisible();
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Confirmer le retrait' }));
    expect(await screen.findByText(/Litige retiré le/)).toBeVisible();
    expect(screen.getByText('Retiré')).toBeVisible();
    expect(screen.queryByLabelText('Ajouter un message')).toBeNull();
  });

  it('montre la décision et les montants de chaque côté', async () => {
    navigation.params = { id: BOOKING_ID };
    const resolved = dispute({
      status: 'RESOLVED',
      canWrite: false,
      canWithdraw: false,
      respondedAt: '2026-12-14T15:00:00.000Z',
      decision: {
        text: 'La panne est confirmée par les photos : deux jours sont remboursés.',
        depositToOwnerAmount: 0,
        depositToRenterAmount: 0,
        renterRefundAmount: 30_000,
        commissionRefundAmount: 3_000,
        payoutReductionAmount: 27_000,
        ownerDebtAmount: 0,
        ownerPayoutAmount: null,
        resolvedAt: '2026-12-16T10:00:00.000Z',
      },
    });
    await renderWithUser(<DisputeCenter audience="manager" />, {
      replies: {
        'GET /api/v1/bookings/received/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes([resolved], [], null),
      },
    });

    const decision = (await screen.findByRole('heading', { name: 'Décision de Dohoun' }))
      .parentElement!;
    expect(within(decision).getByText(/deux jours sont remboursés/)).toBeVisible();
    expect(within(decision).getByText('Remboursé au locataire sur le prix')).toBeVisible();
    expect(within(decision).getByText('Retiré de vos versements retenus')).toBeVisible();
    expect(within(decision).getByText('Commission rendue par Dohoun')).toBeVisible();
    expect(within(decision).queryByText('Caution versée pour vous')).toBeNull();
    expect(screen.getByText('Décision rendue')).toBeVisible();
    expect(screen.queryByLabelText('Ajouter un message')).toBeNull();
  });
});

describe('Litige sur la page de la réservation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('propose de signaler un problème pendant la location', async () => {
    await renderWithUser(
      <DisputesCard bookingId={BOOKING_ID} audience="renter" bookingStatus="IN_PROGRESS" />,
      {
        replies: {
          [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes(
            [],
            ['VEHICLE_PROBLEM', 'LATE_RETURN', 'OTHER'],
          ),
        },
      },
    );
    expect(await screen.findByRole('link', { name: 'Signaler un problème' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}/litige`,
    );
  });

  it('mène le loueur au litige en cours', async () => {
    await renderWithUser(
      <DisputesCard bookingId={BOOKING_ID} audience="manager" bookingStatus="COMPLETED" />,
      { replies: { [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes([dispute()]) } },
    );
    expect(await screen.findByRole('link', { name: 'Suivre le litige' })).toHaveAttribute(
      'href',
      `/compte/demandes/${BOOKING_ID}/litige`,
    );
    expect(screen.getByText(/Répondez avant le/)).toBeVisible();
  });

  it('ne demande rien avant le départ ni quand aucun litige n’est possible', async () => {
    const api = await renderWithUser(
      <DisputesCard bookingId={BOOKING_ID} audience="renter" bookingStatus="ACCEPTED" />,
    );
    expect(api.calls.some((call) => call.path.endsWith('/disputes'))).toBe(false);

    await renderWithUser(
      <DisputesCard bookingId={BOOKING_ID} audience="renter" bookingStatus="CONFIRMED" />,
      {
        replies: {
          [`GET /api/v1/bookings/${BOOKING_ID}/disputes`]: disputes(
            [],
            [],
            'Avant le départ, un problème se règle par une annulation.',
          ),
        },
      },
    );
    await waitFor(() => expect(screen.queryByText('Un problème ?')).toBeNull());
  });
});

describe('Pièces jointes d’un litige', () => {
  it('refuse un format inconnu et plus de cinq fichiers', () => {
    const onChange = vi.fn();
    const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
    const four = ['1.jpg', '2.jpg', '3.jpg', '4.jpg'].map(photo);
    // Un sélecteur neuf à chaque essai : React ignore un second « change » sur le même champ fichier.
    const pick = (files: File[], current: File[] = []) => {
      cleanup();
      renderWithToasts(<AttachmentPicker files={current} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText('Ajouter des photos ou un PDF'), {
        target: { files },
      });
    };

    pick([new File(['x'], 'note.txt', { type: 'text/plain' })]);
    expect(screen.getByText('Formats acceptés : photo JPEG, PNG ou WebP, ou PDF.')).toBeVisible();
    pick([photo('5.jpg'), photo('6.jpg')], four);
    expect(screen.getByText('5 pièces jointes au plus.')).toBeVisible();
    expect(onChange).not.toHaveBeenCalled();

    pick([photo('5.jpg')], four);
    expect(onChange).toHaveBeenCalledWith([...four, expect.objectContaining({ name: '5.jpg' })]);

    fireEvent.click(screen.getByRole('button', { name: 'Retirer 2.jpg' }));
    expect(onChange).toHaveBeenLastCalledWith([four[0], four[2], four[3]]);
  });
});
