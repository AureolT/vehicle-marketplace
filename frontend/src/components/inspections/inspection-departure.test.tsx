import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { InspectionPage } from './inspection-page';
import { InspectionsCard } from './inspections-card';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const BASE = `/api/v1/bookings/${BOOKING_ID}/inspections/departure`;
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

const photo = (kind: string, index = 0) => ({
  id: `0196a0f8-0000-7000-8000-0000000f00${String(index).padStart(2, '0')}`,
  kind,
  contentType: 'image/jpeg',
  url: `https://stockage.test/${kind}.jpg`,
  takenAt: '2026-12-12T08:10:00.000Z',
});

const inspection = (overrides: Record<string, unknown> = {}) => ({
  id: '0196a0f8-0000-7000-8000-0000000e0001',
  kind: 'DEPARTURE',
  status: 'DRAFT',
  version: 0,
  odometerKm: null,
  fuelLevel: null,
  cleanliness: null,
  equipment: [],
  notes: null,
  photos: [],
  damages: [],
  missing: VIEWS,
  depositAmount: 100_000,
  retention: null,
  respondBy: null,
  submittedAt: null,
  submittedBy: null,
  answeredAt: null,
  answerMethod: null,
  renterComment: null,
  remarks: [],
  ...overrides,
});

const complete = (overrides: Record<string, unknown> = {}) =>
  inspection({
    status: 'SUBMITTED',
    version: 1,
    odometerKm: 84_312,
    fuelLevel: 'THREE_QUARTERS',
    cleanliness: 'CLEAN',
    equipment: ['SPARE_WHEEL', 'JACK'],
    photos: VIEWS.map((kind, index) => photo(kind, index)),
    missing: [],
    damages: [
      {
        id: '0196a0f8-0000-7000-8000-0000000d0001',
        area: 'Pare-chocs arrière',
        description: 'Rayure de 10 cm',
        photos: [photo('DAMAGE', 20)],
      },
    ],
    submittedAt: '2026-12-12T08:20:00.000Z',
    submittedBy: 'Koffi M.',
    ...overrides,
  });

const state = (overrides: Record<string, unknown> = {}) => ({
  kind: 'DEPARTURE',
  party: 'MANAGER',
  bookingStatus: 'CONFIRMED',
  opensAt: inHours(-10),
  closesAt: inHours(160),
  editable: true,
  signable: false,
  contestable: false,
  departure: null,
  mileage: null,
  renterPhone: '+229 01 97 •• •• 42',
  notProvided: null,
  inspection: null,
  ...overrides,
});

describe('État des lieux de départ', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('le loueur prend les photos, remplit les relevés et envoie', async () => {
    navigation.params = { id: BOOKING_ID };
    const withFront = state({
      inspection: inspection({ photos: [photo('FRONT')], missing: VIEWS.slice(1) }),
    });
    const allPhotos = state({
      inspection: inspection({
        photos: VIEWS.map((kind, index) => photo(kind, index)),
        missing: [],
      }),
    });
    const { calls } = await renderWithUser(<InspectionPage audience="manager" kind="departure" />, {
      replies: {
        [`GET ${BASE}`]: { status: 200, body: state() },
        [`POST ${BASE}/files`]: [
          { status: 201, body: withFront },
          { status: 201, body: allPhotos },
        ],
        [`PUT ${BASE}`]: { status: 200, body: allPhotos },
        [`POST ${BASE}/submit`]: [
          {
            status: 422,
            body: {
              statusCode: 422,
              error: 'Unprocessable Entity',
              message: 'Il manque : propreté.',
              code: 'INSPECTION_INCOMPLETE',
            },
          },
          {
            status: 200,
            body: state({ editable: false, signable: true, inspection: complete() }),
          },
        ],
      },
    });

    expect(await screen.findByRole('heading', { name: 'État des lieux de départ' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Photos (0 / 8)' })).toBeVisible();
    expect(screen.getByText(/^Encore 8 photos à prendre/)).toBeVisible();
    const submit = screen.getByRole('button', { name: 'Signer et envoyer au locataire' });
    expect(submit).toBeDisabled();
    const shoot = (label: string) =>
      fireEvent.change(screen.getByLabelText(`Prendre la photo : ${label}`), {
        target: { files: [new File(['photo'], 'photo.jpg', { type: 'image/jpeg' })] },
      });
    expect(screen.getByLabelText('Prendre la photo : Avant')).toHaveAttribute(
      'capture',
      'environment',
    );
    shoot('Avant');
    expect(await screen.findByLabelText('Reprendre la photo : Avant')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Photos (1 / 8)' })).toBeVisible();
    shoot('Arrière');
    expect(await screen.findByRole('heading', { name: 'Photos (8 / 8)' })).toBeVisible();
    expect(submit).toBeEnabled();

    fireEvent.change(screen.getByLabelText(/^Kilométrage/), { target: { value: '84 312' } });
    fireEvent.change(screen.getByLabelText('Carburant'), { target: { value: 'THREE_QUARTERS' } });
    fireEvent.click(screen.getByLabelText('Cric'));
    fireEvent.click(screen.getByRole('button', { name: 'Signer et envoyer au locataire' }));
    expect(await screen.findByText('Il manque : propreté.')).toBeVisible();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      odometerKm: 84_312,
      fuelLevel: 'THREE_QUARTERS',
      cleanliness: null,
      equipment: ['JACK'],
      notes: null,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Signer et envoyer au locataire' }));
    expect(
      await screen.findByRole('heading', { name: 'En attente de la signature du locataire' }),
    ).toBeVisible();
    expect(screen.getByText('84 312 km')).toBeVisible();
  });

  it('fait signer le locataire sur le téléphone du loueur avec un code SMS', async () => {
    navigation.params = { id: BOOKING_ID };
    const submitted = state({ editable: false, signable: true, inspection: complete() });
    const { calls } = await renderWithUser(<InspectionPage audience="manager" kind="departure" />, {
      replies: {
        [`GET ${BASE}`]: { status: 200, body: submitted },
        [`POST ${BASE}/signature-code`]: {
          status: 200,
          body: {
            message: 'Code envoyé au locataire, au +229 01 97 •• •• 42.',
            expiresAt: inHours(1),
          },
        },
        [`POST ${BASE}/sign`]: {
          status: 200,
          body: state({
            editable: false,
            bookingStatus: 'IN_PROGRESS',
            inspection: complete({
              status: 'SIGNED',
              answeredAt: '2026-12-12T08:30:00.000Z',
              answerMethod: 'SMS_CODE',
            }),
          }),
        },
      },
    });

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Faire signer avec un code envoyé au +229 01 97 •• •• 42',
      }),
    );
    expect(await screen.findByText(/Code envoyé au locataire/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Valider la signature' }));
    expect(await screen.findByText('Le code reçu par SMS a 6 chiffres.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Code reçu par le locataire'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Valider la signature' }));
    expect(await screen.findByText(/^Signé le .*, avec un code SMS\.$/)).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/sign'))?.body).toEqual({
      version: 1,
      code: '123456',
    });
  });

  it('le locataire vérifie et signe, ou signale une différence', async () => {
    navigation.params = { id: BOOKING_ID };
    const toSign = state({
      party: 'RENTER',
      editable: false,
      signable: true,
      renterPhone: null,
      inspection: complete(),
    });
    const { calls } = await renderWithUser(<InspectionPage audience="renter" kind="departure" />, {
      replies: {
        [`GET ${BASE}`]: { status: 200, body: toSign },
        [`POST ${BASE}/difference`]: {
          status: 200,
          body: state({
            party: 'RENTER',
            editable: false,
            inspection: complete({
              status: 'DRAFT',
              remarks: [
                {
                  kind: 'DIFFERENCE',
                  version: 1,
                  text: 'Le rétroviseur gauche est fissuré.',
                  author: 'Rodrigue A.',
                  createdAt: '2026-12-12T08:25:00.000Z',
                },
              ],
            }),
          }),
        },
      },
    });

    expect(await screen.findByText('84 312 km')).toBeVisible();
    expect(screen.getByText('Roue de secours, Cric')).toBeVisible();
    expect(screen.getByText('Pare-chocs arrière')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Je confirme et je signe' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Signaler une différence' }));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer au loueur' }));
    expect(await screen.findByText(/Décrivez la différence/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('Ce qui ne correspond pas'), {
      target: { value: 'Le rétroviseur gauche est fissuré.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer au loueur' }));
    expect(await screen.findByText(/Le loueur corrige l’état des lieux/)).toBeVisible();
    expect(screen.getByText('« Le rétroviseur gauche est fissuré. »')).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/difference'))?.body).toEqual({
      version: 1,
      comment: 'Le rétroviseur gauche est fissuré.',
    });
  });

  it('le locataire signe dans son compte', async () => {
    navigation.params = { id: BOOKING_ID };
    const { calls } = await renderWithUser(<InspectionPage audience="renter" kind="departure" />, {
      replies: {
        [`GET ${BASE}`]: {
          status: 200,
          body: state({ party: 'RENTER', editable: false, signable: true, inspection: complete() }),
        },
        [`POST ${BASE}/sign`]: {
          status: 200,
          body: state({
            party: 'RENTER',
            editable: false,
            bookingStatus: 'IN_PROGRESS',
            inspection: complete({
              status: 'SIGNED',
              answeredAt: '2026-12-12T08:30:00.000Z',
              answerMethod: 'APP',
            }),
          }),
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Je confirme et je signe' }));
    expect(await screen.findByText(/^Signé le .*, dans l’application\.$/)).toBeVisible();
    expect(calls.find((c) => c.path.endsWith('/sign'))?.body).toEqual({ version: 1 });
  });

  it('laisse le locataire déclarer le véhicule non remis depuis sa réservation', async () => {
    const { calls } = await renderWithUser(
      <InspectionsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="CONFIRMED" />,
      {
        replies: {
          [`GET ${BASE}`]: {
            status: 200,
            body: state({
              party: 'RENTER',
              editable: false,
              renterPhone: null,
              notProvided: { from: inHours(-1), allowed: true },
            }),
          },
          [`POST /api/v1/bookings/mine/${BOOKING_ID}/not-provided`]: { status: 200, body: {} },
        },
      },
    );
    expect(await screen.findByText('Pas encore envoyé par le loueur')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Déclarer le véhicule non remis' }));
    expect(screen.getByText(/annulée du fait du loueur/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer : véhicule non remis' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/compte/reservations/${BOOKING_ID}`),
    );
    expect(calls.some((c) => c.path.endsWith('/not-provided'))).toBe(true);
  });

  it('montre au loueur quand l’état des lieux s’ouvre', async () => {
    await renderWithUser(
      <InspectionsCard bookingId={BOOKING_ID} audience="manager" bookingStatus="CONFIRMED" />,
      {
        replies: {
          [`GET ${BASE}`]: {
            status: 200,
            body: state({ editable: false, opensAt: inHours(48) }),
          },
        },
      },
    );
    expect(await screen.findByText(/^S’ouvre le /)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Voir' })).toHaveAttribute(
      'href',
      `/compte/demandes/${BOOKING_ID}/etat-des-lieux/depart`,
    );
  });
});
