import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { InspectionPage } from './inspection-page';
import { InspectionsCard } from './inspections-card';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const BASE = `/api/v1/bookings/${BOOKING_ID}/inspections`;
const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();
const VIEWS = [
  'FRONT',
  'BACK',
  'LEFT',
  'RIGHT',
  'DASHBOARD',
  'INTERIOR_FRONT',
  'INTERIOR_BACK',
  'TRUNK',
];

const photo = (kind: string, index: number, prefix = 'retour', contentType = 'image/jpeg') => ({
  id: `0196a0f8-0000-7000-8000-0000000f${prefix === 'retour' ? '1' : '0'}0${String(index).padStart(2, '0')}`,
  kind,
  contentType,
  url: `https://stockage.test/${prefix}-${kind}`,
  takenAt: '2026-12-19T08:10:00.000Z',
});

const base = {
  version: 1,
  equipment: ['SPARE_WHEEL'],
  notes: null,
  damages: [],
  missing: [],
  depositAmount: 100_000,
  retention: null,
  respondBy: null,
  submittedBy: 'Sèna H.',
  answeredAt: null,
  answerMethod: null,
  renterComment: null,
  remarks: [],
};

const departure = {
  ...base,
  id: '0196a0f8-0000-7000-8000-0000000e0001',
  kind: 'DEPARTURE',
  status: 'SIGNED',
  odometerKm: 84_312,
  fuelLevel: 'THREE_QUARTERS',
  cleanliness: 'CLEAN',
  photos: VIEWS.map((kind, index) => photo(kind, index, 'depart')),
  submittedAt: '2026-12-12T08:20:00.000Z',
  answeredAt: '2026-12-12T08:30:00.000Z',
  answerMethod: 'APP',
};

const returned = (overrides: Record<string, unknown> = {}) => ({
  ...base,
  id: '0196a0f8-0000-7000-8000-0000000e0002',
  kind: 'RETURN',
  status: 'SUBMITTED',
  odometerKm: 85_498,
  fuelLevel: 'HALF',
  cleanliness: 'CLEAN',
  photos: [
    ...VIEWS.map((kind, index) => photo(kind, index)),
    photo('RETENTION_PROOF', 9, 'retour', 'application/pdf'),
  ],
  damages: [
    {
      id: '0196a0f8-0000-7000-8000-0000000d0002',
      area: 'Portière arrière droite',
      description: 'Rayure de 15 cm',
      photos: [photo('DAMAGE', 10)],
    },
  ],
  retention: { amount: 25_000, reason: 'DAMAGE', comment: 'Réparation chez le carrossier' },
  respondBy: inHours(40),
  submittedAt: '2026-12-19T09:15:00.000Z',
  ...overrides,
});

const state = (overrides: Record<string, unknown> = {}) => ({
  kind: 'RETURN',
  party: 'RENTER',
  bookingStatus: 'IN_PROGRESS',
  opensAt: inHours(-150),
  closesAt: inHours(60),
  editable: false,
  signable: true,
  contestable: true,
  departure,
  mileage: { includedKm: 1400, drivenKm: 1186 },
  renterPhone: null,
  notProvided: null,
  inspection: returned(),
  ...overrides,
});

describe('État des lieux de retour', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('le loueur compare au départ et demande une retenue au plus égale à la caution', async () => {
    navigation.params = { id: BOOKING_ID };
    const draft = state({
      party: 'DRIVER',
      editable: true,
      signable: false,
      contestable: false,
      mileage: { includedKm: 1400, drivenKm: null },
      inspection: returned({
        status: 'DRAFT',
        version: 0,
        odometerKm: null,
        fuelLevel: null,
        cleanliness: null,
        photos: VIEWS.slice(1).map((kind, index) => photo(kind, index)),
        missing: ['FRONT'],
        damages: [],
        retention: null,
        respondBy: null,
        submittedAt: null,
      }),
    });
    const { calls } = await renderWithUser(<InspectionPage audience="driver" kind="return" />, {
      replies: {
        [`GET ${BASE}/return`]: { status: 200, body: draft },
        [`PUT ${BASE}/return`]: { status: 200, body: draft },
      },
    });

    expect(await screen.findByRole('heading', { name: 'État des lieux de retour' })).toBeVisible();
    expect(screen.getByAltText('Au départ : Avant')).toHaveAttribute(
      'src',
      'https://stockage.test/depart-FRONT',
    );
    expect(screen.getByRole('heading', { name: 'Nouveaux dégâts' })).toBeVisible();
    expect(screen.getByText(/Caution de 100\s000 FCFA, conservée par Dohoun/)).toBeVisible();

    fireEvent.click(screen.getByLabelText('Demander une retenue sur la caution'));
    fireEvent.change(screen.getByLabelText(/^Montant retenu/), { target: { value: '150000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les relevés' }));
    expect(await screen.findByText(/Un montant entier entre 1 et 100\s000 FCFA/)).toBeVisible();
    expect(screen.getByText('Choisissez un motif.')).toBeVisible();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);

    fireEvent.change(screen.getByLabelText(/^Montant retenu/), { target: { value: '25 000' } });
    fireEvent.change(screen.getByLabelText('Motif'), { target: { value: 'DAMAGE' } });
    fireEvent.change(screen.getByLabelText('Explication'), {
      target: { value: 'Réparation chez le carrossier' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les relevés' }));
    expect(await screen.findByText('Relevés enregistrés.')).toBeVisible();
    expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({
      retention: { amount: 25_000, reason: 'DAMAGE', comment: 'Réparation chez le carrossier' },
    });
    expect(screen.getByLabelText('Justificatif de la retenue (photo ou PDF)')).toHaveAttribute(
      'accept',
      'image/*,application/pdf',
    );
  });

  it('le locataire compare et voit ce qui lui sera rendu, puis conteste la retenue', async () => {
    navigation.params = { id: BOOKING_ID };
    const { calls } = await renderWithUser(<InspectionPage audience="renter" kind="return" />, {
      replies: {
        [`GET ${BASE}/return`]: { status: 200, body: state() },
        [`POST ${BASE}/return/contest`]: {
          status: 200,
          body: state({
            bookingStatus: 'COMPLETED',
            signable: false,
            contestable: false,
            inspection: returned({
              status: 'CONTESTED',
              answeredAt: '2026-12-19T12:00:00.000Z',
              answerMethod: 'APP',
              renterComment: 'La rayure était là au départ.',
            }),
          }),
        },
      },
    });

    expect(await screen.findByText('En attente de votre réponse')).toBeVisible();
    expect(screen.getByText('1 186 km sur 1 400 km inclus')).toBeVisible();
    expect(screen.getByText('Moins qu’au départ')).toBeVisible();
    expect(screen.getByAltText('Départ, avant')).toBeVisible();
    expect(screen.getByAltText('Retour, avant')).toBeVisible();
    expect(screen.getByText('Portière arrière droite')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir le justificatif (PDF)' })).toHaveAttribute(
      'href',
      'https://stockage.test/retour-RETENTION_PROOF',
    );
    const deposit = within(screen.getByRole('region', { name: 'Caution' }));
    expect(deposit.getByText('Restitué si vous acceptez')).toBeVisible();
    expect(deposit.getByText(/^75\s000 FCFA$/)).toBeVisible();
    expect(screen.getByText(/^Répondez avant le /)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Je conteste la retenue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma contestation' }));
    expect(await screen.findByText(/Expliquez pourquoi vous contestez/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Pourquoi contestez-vous la retenue ?'), {
      target: { value: 'La rayure était là au départ.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma contestation' }));
    expect(await screen.findByText(/^Retenue contestée le /)).toBeVisible();
    expect(screen.getByText('Conservée par Dohoun jusqu’à la décision de l’équipe')).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/contest'))?.body).toEqual({
      version: 1,
      comment: 'La rayure était là au départ.',
    });
  });

  it('le locataire accepte : la location est terminée', async () => {
    navigation.params = { id: BOOKING_ID };
    const { calls } = await renderWithUser(<InspectionPage audience="renter" kind="return" />, {
      replies: {
        [`GET ${BASE}/return`]: {
          status: 200,
          body: state({ contestable: false, inspection: returned({ retention: null }) }),
        },
        [`POST ${BASE}/return/sign`]: {
          status: 200,
          body: state({
            bookingStatus: 'COMPLETED',
            signable: false,
            contestable: false,
            inspection: returned({
              retention: null,
              status: 'SIGNED',
              answeredAt: '2026-12-19T12:00:00.000Z',
              answerMethod: 'APP',
            }),
          }),
        },
      },
    });
    expect(await screen.findByText('Restitué si vous acceptez')).toBeVisible();
    expect(screen.getAllByText(/^100\s000 FCFA$/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Je conteste la retenue' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'J’accepte et je signe' }));
    expect(await screen.findByText(/^Accepté le .*, dans l’application\.$/)).toBeVisible();
    expect(screen.getByText('Restitué')).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/sign'))?.body).toEqual({ version: 1 });
  });

  it('montre le départ et le retour sur la réservation en cours', async () => {
    await renderWithUser(
      <InspectionsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="IN_PROGRESS" />,
      {
        replies: {
          [`GET ${BASE}/departure`]: {
            status: 200,
            body: state({
              kind: 'DEPARTURE',
              signable: false,
              contestable: false,
              departure: null,
              mileage: null,
              inspection: departure,
            }),
          },
          [`GET ${BASE}/return`]: { status: 200, body: state() },
        },
      },
    );
    expect(await screen.findByText(/^À examiner avant le /)).toBeVisible();
    expect(screen.getByText(/^Signé le /)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Examiner' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}/etat-des-lieux/retour`,
    );
  });
});
