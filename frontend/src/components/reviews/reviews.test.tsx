import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { BookingReviewsCard } from './booking-reviews-card';
import { LeaveReview } from './leave-review';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const review = (overrides: Record<string, unknown> = {}) => ({
  id: '0196a0f8-0000-7000-8000-00000000r001',
  side: 'OWNER',
  author: 'Koffi M.',
  period: '2026-12',
  rating: 4,
  vehicleRating: 5,
  punctualityRating: 4,
  communicationRating: 4,
  comment: 'Locataire soigneux, véhicule rendu propre.',
  publishedAt: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-19T10:00:00.000Z',
  reportedByMe: false,
  ...overrides,
});

const state = (overrides: Record<string, unknown> = {}) => ({
  side: 'RENTER',
  subject: 'Koffi M.',
  bookingStatus: 'COMPLETED',
  writable: true,
  writeBy: inDays(10),
  mine: null,
  theirs: null,
  ...overrides,
});

const trip = {
  status: 200,
  body: {
    vehicle: { make: 'Toyota', model: 'RAV4' },
    startsOn: '2026-12-12',
    endsOn: '2026-12-18',
  },
};

describe('Avis', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envoie l’avis du locataire avec ses quatre notes', async () => {
    navigation.params = { id: BOOKING_ID };
    const api = await renderWithUser(<LeaveReview audience="renter" />, {
      replies: {
        'GET /api/v1/bookings/mine/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: { status: 200, body: state() },
        [`POST /api/v1/bookings/${BOOKING_ID}/reviews`]: {
          status: 201,
          body: state({ writable: false, mine: review({ side: 'RENTER', publishedAt: null }) }),
        },
      },
    });

    expect(
      await screen.findByRole('heading', { name: 'Comment s’est passée votre location ?' }),
    ).toBeVisible();
    expect(await screen.findByText(/Toyota RAV4 · Koffi M\. · du/)).toBeVisible();
    expect(screen.getByRole('group', { name: 'État du véhicule' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Envoyer mon avis' }));
    expect(await screen.findAllByText('Choisissez une note.')).toHaveLength(4);
    expect(api.calls.some((call) => call.method === 'POST')).toBe(false);

    const pick = (group: string, stars: string) =>
      fireEvent.click(
        screen.getByRole('group', { name: group }).querySelector(`input[value="${stars}"]`)!,
      );
    pick('Note générale', '5');
    pick('État du véhicule', '4');
    pick('Ponctualité de la remise', '5');
    pick('Communication', '5');
    fireEvent.change(screen.getByLabelText('Votre commentaire (facultatif)'), {
      target: { value: '  Très bon accueil.  ' },
    });
    expect(screen.getByText(/21 \/ 1000 caractères/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer mon avis' }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/compte/reservations/${BOOKING_ID}`),
    );
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      rating: 5,
      vehicleRating: 4,
      punctualityRating: 5,
      communicationRating: 5,
      comment: 'Très bon accueil.',
    });
    expect(await screen.findByText('Avis envoyé.')).toBeVisible();
  });

  it('montre le refus d’un commentaire avec des coordonnées sous le champ', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<LeaveReview audience="manager" />, {
      replies: {
        'GET /api/v1/bookings/received/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: {
          status: 200,
          body: state({ side: 'OWNER', subject: 'Rodrigue A.' }),
        },
        [`POST /api/v1/bookings/${BOOKING_ID}/reviews`]: {
          status: 400,
          body: {
            statusCode: 400,
            error: 'Bad Request',
            message: [
              'comment: Retirez les coordonnées et les liens : les échanges passent par Dohoun.',
            ],
          },
        },
      },
    });
    expect(
      await screen.findByRole('heading', {
        name: 'Comment s’est passée la location avec Rodrigue A. ?',
      }),
    ).toBeVisible();
    for (const group of [
      'Note générale',
      'Soin du véhicule',
      'Ponctualité (remise et retour)',
      'Communication',
    ]) {
      fireEvent.click(
        screen.getByRole('group', { name: group }).querySelector('input[value="4"]')!,
      );
    }
    fireEvent.change(screen.getByLabelText('Votre commentaire (facultatif)'), {
      target: { value: 'Appelez le 97 00 00 00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer mon avis' }));
    expect(
      await screen.findByText(
        'Retirez les coordonnées et les liens : les échanges passent par Dohoun.',
      ),
    ).toBeVisible();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('n’offre plus le formulaire quand l’avis est envoyé', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<LeaveReview audience="renter" />, {
      replies: {
        'GET /api/v1/bookings/mine/*': trip,
        [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: {
          status: 200,
          body: state({ writable: false, mine: review({ side: 'RENTER', publishedAt: null }) }),
        },
      },
    });
    expect(
      await screen.findByText('Votre avis est déjà envoyé : il ne peut plus être modifié.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Envoyer mon avis' })).toBeNull();
  });

  it('invite à écrire depuis la réservation terminée', async () => {
    await renderWithUser(
      <BookingReviewsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="COMPLETED" />,
      {
        replies: { [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: { status: 200, body: state() } },
      },
    );
    expect(await screen.findByRole('link', { name: 'Laisser un avis' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}/avis`,
    );
    expect(screen.getByText(/^Notez Koffi M\. avant le/)).toBeVisible();
  });

  it('dit que l’avis attend celui de l’autre partie, puis montre les deux', async () => {
    const pending = state({
      writable: false,
      mine: review({ side: 'RENTER', author: 'Rodrigue A.', publishedAt: null }),
    });
    await renderWithUser(
      <BookingReviewsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="COMPLETED" />,
      {
        replies: { [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: { status: 200, body: pending } },
      },
    );
    expect(
      await screen.findByText(
        /Votre avis est envoyé\. Il sera publié en même temps que celui de Koffi M\./,
      ),
    ).toBeVisible();
  });

  it('montre l’avis publié de l’autre partie avec le détail des notes', async () => {
    const published = state({
      writable: false,
      mine: review({ side: 'RENTER', author: 'Rodrigue A.', comment: null }),
      theirs: review(),
    });
    await renderWithUser(
      <BookingReviewsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="COMPLETED" />,
      {
        replies: {
          [`GET /api/v1/bookings/${BOOKING_ID}/reviews`]: { status: 200, body: published },
        },
      },
    );
    expect(await screen.findByRole('heading', { name: 'Avis de Koffi M.' })).toBeVisible();
    expect(screen.getByText('Locataire soigneux, véhicule rendu propre.')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Soin du véhicule : 5 sur 5' })).toBeVisible();
    expect(screen.getByText('Koffi M. · décembre 2026')).toBeVisible();
  });

  it('ne charge rien avant la fin de la location', async () => {
    const api = await renderWithUser(
      <BookingReviewsCard bookingId={BOOKING_ID} audience="renter" bookingStatus="IN_PROGRESS" />,
    );
    expect(screen.queryByRole('heading', { name: 'Avis' })).toBeNull();
    expect(api.calls.some((call) => call.path.endsWith('/reviews'))).toBe(false);
  });
});
