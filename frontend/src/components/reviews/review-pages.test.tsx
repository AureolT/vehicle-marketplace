import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MyReviews } from '@/app/compte/avis/my-reviews';
import type { Review } from '@/lib/reviews';
import { mockApi } from '@/test/api-mock';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { renderWithUser } from '@/test/render-with-user';
import { ReportReview } from './report-review';
import { ReviewList } from './review-list';
import { RatingBadge } from './stars';

const LISTING_ID = '0196a0f8-0000-7000-8000-00000000a001';

const review = (n: number, overrides: Partial<Review> = {}): Review => ({
  id: `0196a0f8-0000-7000-8000-0000000r${String(n).padStart(4, '0')}`,
  side: 'RENTER',
  author: `Client ${n}.`,
  period: '2026-11',
  rating: 5,
  vehicleRating: 5,
  punctualityRating: 4,
  communicationRating: 5,
  comment: `Commentaire ${n}`,
  publishedAt: '2026-12-01T10:00:00.000Z',
  createdAt: '2026-11-30T10:00:00.000Z',
  reportedByMe: false,
  ...overrides,
});

const rating = (count: number, average: number | null) => ({
  count,
  average,
  vehicleAverage: average === null ? null : 4.9,
  punctualityAverage: average === null ? null : 4.2,
  communicationAverage: average === null ? null : 5,
});

describe('Avis publiés', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('montre « Nouveau » sous 3 avis, puis la moyenne', () => {
    const { rerender } = renderWithToasts(<RatingBadge rating={rating(2, null)} />);
    expect(screen.getByText('Nouveau · 2 avis')).toBeVisible();
    rerender(<RatingBadge rating={rating(23, 4.8)} />);
    expect(screen.getByText('4,8')).toBeVisible();
    expect(screen.getByText('· 23 avis')).toBeVisible();
  });

  it('liste les avis d’une annonce avec les moyennes, 10 par 10', async () => {
    const page = (number: number, items: Review[]) => ({
      status: 200,
      body: { rating: rating(12, 4.7), data: items, page: number, pageSize: 10, total: 12 },
    });
    const api = mockApi({
      [`GET /api/v1/listings/${LISTING_ID}/reviews`]: [
        page(
          1,
          Array.from({ length: 10 }, (_, i) => review(i + 1)),
        ),
        page(2, [review(11), review(12)]),
      ],
    });
    renderWithToasts(<ReviewList source={{ kind: 'listing', id: LISTING_ID }} />);
    expect(await screen.findByText('Commentaire 1')).toBeVisible();
    expect(screen.getByText('4,7')).toBeVisible();
    expect(screen.getByText('État du véhicule').nextSibling).toHaveTextContent('4,9');
    expect(screen.getByText('Ponctualité de la remise').nextSibling).toHaveTextContent('4,2');
    fireEvent.click(screen.getByRole('button', { name: 'Voir plus d’avis' }));
    expect(await screen.findByText('Commentaire 12')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Voir plus d’avis' })).toBeNull();
    expect(api.calls.map((call) => call.path)).toEqual([
      `/api/v1/listings/${LISTING_ID}/reviews`,
      `/api/v1/listings/${LISTING_ID}/reviews`,
    ]);
  });

  it('dit quand il n’y a pas encore d’avis', async () => {
    mockApi({
      [`GET /api/v1/listings/${LISTING_ID}/reviews`]: {
        status: 200,
        body: { rating: rating(0, null), data: [], page: 1, pageSize: 10, total: 0 },
      },
    });
    renderWithToasts(
      <ReviewList source={{ kind: 'listing', id: LISTING_ID }} emptyText="Pas encore d’avis." />,
    );
    expect(await screen.findByText('Pas encore d’avis.')).toBeVisible();
  });
});

describe('Signaler un avis', () => {
  afterEach(() => vi.unstubAllGlobals());
  const target = review(1);

  it('enregistre un signalement avec son motif', async () => {
    const api = mockApi({
      'GET /api/v1/auth/me': { status: 200, body: {} },
      [`POST /api/v1/reviews/${target.id}/reports`]: {
        status: 201,
        body: { id: 'x', reviewId: target.id, reason: 'PERSONAL_DATA', createdAt: '' },
      },
    });
    renderWithToasts(<ReportReview review={target} />);
    fireEvent.click(screen.getByRole('button', { name: 'Signaler' }));
    const form = await screen.findByRole('form', { name: 'Signaler cet avis' });
    fireEvent.submit(form);
    expect(await screen.findByText('Choisissez un motif.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Motif'), { target: { value: 'PERSONAL_DATA' } });
    fireEvent.change(screen.getByLabelText('Précision (facultatif)'), {
      target: { value: 'Mon numéro est dans le texte' },
    });
    fireEvent.submit(form);
    expect(await screen.findByText('Vous avez signalé cet avis.')).toBeVisible();
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      reason: 'PERSONAL_DATA',
      comment: 'Mon numéro est dans le texte',
    });
  });

  it('envoie un visiteur se connecter', async () => {
    navigation.pathname = `/vehicules/${LISTING_ID}`;
    mockApi({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { statusCode: 401, error: 'Unauthorized', message: 'Authentification requise.' },
      },
    });
    renderWithToasts(<ReportReview review={target} />);
    fireEvent.click(screen.getByRole('button', { name: 'Signaler' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        `/connexion?suite=${encodeURIComponent(`/vehicules/${LISTING_ID}`)}`,
      ),
    );
  });

  it('montre le refus de signaler son propre avis', async () => {
    mockApi({
      'GET /api/v1/auth/me': { status: 200, body: {} },
      [`POST /api/v1/reviews/${target.id}/reports`]: {
        status: 409,
        body: {
          statusCode: 409,
          error: 'Conflict',
          message: 'Vous ne pouvez pas signaler votre propre avis.',
          code: 'REVIEW_OWN',
        },
      },
    });
    renderWithToasts(<ReportReview review={target} />);
    fireEvent.click(screen.getByRole('button', { name: 'Signaler' }));
    fireEvent.change(await screen.findByLabelText('Motif'), { target: { value: 'FAKE' } });
    fireEvent.submit(screen.getByRole('form', { name: 'Signaler cet avis' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vous ne pouvez pas signaler votre propre avis.',
    );
  });

  it('dit que l’avis est déjà signalé', () => {
    renderWithToasts(<ReportReview review={review(1, { reportedByMe: true })} />);
    expect(screen.getByText('Vous avez signalé cet avis.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
  });
});

describe('Mes avis', () => {
  afterEach(() => vi.unstubAllGlobals());

  const accountReview = (overrides: Record<string, unknown>) => ({
    ...review(1),
    bookingId: '0196a0f8-0000-7000-8000-00000000b001',
    vehicle: 'Toyota RAV4',
    subject: 'Rodrigue A.',
    ...overrides,
  });

  it('liste les avis reçus avec un lien vers la réservation', async () => {
    await renderWithUser(<MyReviews />, {
      replies: {
        'GET /api/v1/reviews/mine': {
          status: 200,
          body: {
            data: [accountReview({ side: 'OWNER', author: 'Koffi M.', comment: 'Soigneux.' })],
            page: 1,
            pageSize: 10,
            total: 1,
          },
        },
      },
    });
    expect(await screen.findByText('Soigneux.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Toyota RAV4' })).toHaveAttribute(
      'href',
      '/compte/reservations/0196a0f8-0000-7000-8000-00000000b001',
    );
    expect(screen.getByText(/par Koffi M\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Signaler' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Reçus' })).toHaveAttribute('aria-current', 'page');
  });

  it('liste les avis écrits, en attente de publication ou non', async () => {
    navigation.search = new URLSearchParams('onglet=ecrits');
    const api = await renderWithUser(<MyReviews />, {
      replies: {
        'GET /api/v1/reviews/mine': {
          status: 200,
          body: {
            data: [accountReview({ subject: 'Koffi M.', publishedAt: null })],
            page: 1,
            pageSize: 10,
            total: 1,
          },
        },
      },
    });
    expect(await screen.findByText(/sur Koffi M\. · en attente de publication/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull();
    expect(api.calls.some((call) => call.path === '/api/v1/reviews/mine')).toBe(true);
  });

  it('dit à l’auteur que son avis est masqué par la modération', async () => {
    navigation.search = new URLSearchParams('onglet=ecrits');
    await renderWithUser(<MyReviews />, {
      replies: {
        'GET /api/v1/reviews/mine': {
          status: 200,
          body: {
            data: [accountReview({ subject: 'Koffi M.', hidden: true })],
            page: 1,
            pageSize: 10,
            total: 1,
          },
        },
      },
    });
    expect(await screen.findByText('Masqué par la modération')).toBeVisible();
    expect(screen.getByText(/Vous seul le voyez encore/)).toBeVisible();
    expect(screen.getByText(/sur Koffi M\./)).not.toHaveTextContent('en attente');
  });
});
