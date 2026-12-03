import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayIso } from '@/lib/calendar';
import type { Vehicle } from '@/lib/vehicles';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { VehicleDetail } from './[id]/vehicle-detail';

const owner = { roles: ['RENTER' as const, 'OWNER' as const] };
const vehicle: Vehicle = {
  id: '0196a0f8-0000-7000-8000-0000000000a1',
  ownerUserId: '0196a0f8-5a3e-7c39-9d1e-2b4f6a8c0e12',
  agencyId: null,
  status: 'PUBLISHED',
  category: 'SUV',
  make: 'Toyota',
  model: 'RAV4',
  year: 2019,
  transmission: 'AUTOMATIC',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  color: 'Gris',
  description: null,
  registrationNumber: 'AB 1234 RB',
  countryCode: 'BJ',
  cityId: '0196a0f8-0000-7000-8000-0000000c0001',
  city: { id: '0196a0f8-0000-7000-8000-0000000c0001', name: 'Cotonou', slug: 'cotonou' },
  district: 'Fidjrossè',
  currency: 'XOF',
  dailyPrice: 25000,
  weeklyDiscountPercent: null,
  monthlyDiscountPercent: null,
  depositAmount: 150000,
  dailyMileageLimitKm: null,
  driverOption: 'WITHOUT_DRIVER',
  driverDailyPrice: null,
  minRentalDays: 1,
  maxRentalDays: 30,
  noticeDays: 1,
  photoCount: 4,
  publishedAt: '2026-11-29T08:00:00.000Z',
  suspendedAt: null,
  suspensionReason: null,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-29T08:00:00.000Z',
};
const detailPath = `/api/v1/vehicles/${vehicle.id}`;

// Jours du mois en cours qui restent à venir : le test ne dépend pas de la date du jour.
const [year, month] = todayIso().split('-').map(Number) as [number, number];
const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
const today = Number(todayIso().slice(8));
const iso = (day: number) => `${todayIso().slice(0, 8)}${String(day).padStart(2, '0')}`;

describe('Calendrier d’une annonce', () => {
  beforeEach(() => {
    navigation.params = { id: vehicle.id };
  });
  afterEach(() => vi.unstubAllGlobals());

  const render = (replies = {}) =>
    renderWithUser(<VehicleDetail />, {
      user: owner,
      replies: { [`GET ${detailPath}`]: { status: 200, body: vehicle }, ...replies },
    });

  it('affiche les jours bloqués du mois, barrés et non cliquables', async () => {
    const day = Math.min(today + 1, lastDay);
    await render({
      [`GET ${detailPath}/unavailabilities`]: {
        status: 200,
        body: [
          {
            id: '0196a0f8-0000-7000-8000-0000000000u1',
            startsOn: iso(day),
            endsOn: iso(day),
            note: 'Révision',
            createdAt: '2026-11-29T08:00:00.000Z',
          },
        ],
      },
    });
    const card = await screen.findByRole('region', { name: 'Calendrier' });
    const blocked = await within(card).findByRole('button', { name: /: bloqué$/ });
    expect(blocked).toBeDisabled();
    expect(within(card).getByRole('list', { name: 'Périodes bloquées' })).toHaveTextContent(
      'Révision',
    );
    if (today > 1) {
      expect(within(card).getByRole('button', { name: /^1 .*: passé$/ })).toBeDisabled();
    }
    expect(within(card).getByRole('button', { name: 'Mois précédent' })).toBeDisabled();
  });

  it('montre une réservation acceptée avec un lien vers elle, sans « Débloquer »', async () => {
    const day = Math.min(today + 1, lastDay);
    const bookingId = '0196a0f8-0000-7000-8000-00000000b001';
    await render({
      [`GET ${detailPath}/unavailabilities`]: {
        status: 200,
        body: [
          {
            id: '0196a0f8-0000-7000-8000-0000000000u2',
            startsOn: iso(day),
            endsOn: iso(day),
            note: null,
            bookingId,
            createdAt: '2026-11-29T08:00:00.000Z',
          },
        ],
      },
    });
    const card = await screen.findByRole('region', { name: 'Calendrier' });
    expect(await within(card).findByRole('button', { name: /: réservé$/ })).toBeDisabled();
    const periods = within(card).getByRole('list', { name: 'Périodes bloquées' });
    expect(within(periods).getByRole('link', { name: 'Voir la réservation' })).toHaveAttribute(
      'href',
      `/compte/demandes/${bookingId}`,
    );
    expect(within(periods).queryByRole('button', { name: 'Débloquer' })).toBeNull();
  });

  it('bloque une période choisie en cliquant sur deux jours, avec une note privée', async () => {
    const start = today;
    const end = Math.min(today + 2, lastDay);
    const api = await render({
      [`POST ${detailPath}/unavailabilities`]: {
        status: 201,
        body: {
          id: '0196a0f8-0000-7000-8000-0000000000u2',
          startsOn: iso(start),
          endsOn: iso(end),
          note: 'Usage personnel',
          createdAt: '2026-11-29T08:00:00.000Z',
        },
      },
    });
    const card = await screen.findByRole('region', { name: 'Calendrier' });
    fireEvent.click(within(card).getByRole('button', { name: new RegExp(`^${start} .*: libre$`) }));
    if (end > start) {
      fireEvent.click(within(card).getByRole('button', { name: new RegExp(`^${end} .*: libre$`) }));
    }
    expect(within(card).getByLabelText('Du')).toHaveValue(iso(start));
    expect(within(card).getByLabelText('Au (inclus)')).toHaveValue(iso(end));
    fireEvent.change(within(card).getByLabelText(/^Note privée/), {
      target: { value: 'Usage personnel' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Bloquer ces dates' }));

    await waitFor(() =>
      expect(
        api.calls.find((c) => c.method === 'POST' && c.path === `${detailPath}/unavailabilities`)
          ?.body,
      ).toEqual({ startsOn: iso(start), endsOn: iso(end), note: 'Usage personnel' }),
    );
  });

  it('explique un chevauchement refusé par l’API', async () => {
    await render({
      [`POST ${detailPath}/unavailabilities`]: {
        status: 409,
        body: {
          statusCode: 409,
          error: 'Conflict',
          message: 'Cette période chevauche une indisponibilité déjà prévue.',
        },
      },
    });
    const card = await screen.findByRole('region', { name: 'Calendrier' });
    fireEvent.click(within(card).getByRole('button', { name: new RegExp(`^${today} .*: libre$`) }));
    fireEvent.click(within(card).getByRole('button', { name: 'Bloquer ces dates' }));
    expect(
      await within(card).findByText('Cette période chevauche une indisponibilité déjà prévue.'),
    ).toBeInTheDocument();
  });

  it('enregistre les règles de location et signale une valeur non numérique', async () => {
    const api = await render({
      [`PATCH ${detailPath}`]: {
        status: 200,
        body: { ...vehicle, minRentalDays: 2, maxRentalDays: 14, noticeDays: 2 },
      },
    });
    const card = await screen.findByRole('region', { name: 'Calendrier' });
    fireEvent.change(within(card).getByLabelText(/^Durée minimale/), { target: { value: 'deux' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer les règles' }));
    expect(await within(card).findByText('Saisissez un nombre de jours.')).toBeInTheDocument();

    fireEvent.change(within(card).getByLabelText(/^Durée minimale/), { target: { value: '2' } });
    fireEvent.change(within(card).getByLabelText(/^Durée maximale/), { target: { value: '14' } });
    fireEvent.change(within(card).getByLabelText(/^Préavis/), { target: { value: '2' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer les règles' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
        minRentalDays: 2,
        maxRentalDays: 14,
        noticeDays: 2,
      }),
    );
  });
});
