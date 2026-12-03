import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { ContractCard, ContractPage } from './contract';

const BOOKING_ID = '0196a0f8-0000-7000-8000-00000000b001';
const CONTRACT_PATH = `GET /api/v1/bookings/${BOOKING_ID}/contract`;

const contract = (overrides: Record<string, unknown> = {}) => ({
  status: 'ACCEPTED',
  bookingId: BOOKING_ID,
  reference: 'DH-7K3M9QX2',
  templateVersion: 1,
  sha256: 'a'.repeat(64),
  frozenAt: '2026-12-03T10:00:00.000Z',
  cancelledAt: null,
  owner: {
    kind: 'AGENCY',
    name: 'Cotonou Auto Location',
    city: 'Cotonou',
    verified: true,
    representedBy: 'Koffi Mensah',
  },
  renter: {
    firstName: 'Rodrigue',
    lastName: 'Agossou',
    identityVerified: true,
    driverLicenseVerified: true,
  },
  vehicle: {
    make: 'Toyota',
    model: 'RAV4',
    year: 2019,
    color: 'Gris',
    registrationNumber: 'RB 1234 BJ',
    city: 'Cotonou',
    district: 'Cadjèhoun',
  },
  period: {
    startsOn: '2026-12-12',
    endsOn: '2026-12-18',
    days: 7,
    withDriver: false,
    dailyMileageLimitKm: 200,
    includedKm: 1400,
  },
  price: {
    currency: 'XOF',
    dailyPrice: 25_000,
    baseAmount: 175_000,
    discountPercent: 10,
    discountAmount: 17_500,
    driverAmount: 0,
    totalAmount: 157_500,
    depositAmount: 100_000,
    commissionRateBps: 1000,
    commissionAmount: 15_750,
  },
  clauses: [
    { id: 'usage', title: 'Usage du véhicule', text: 'Le véhicule est conduit par le locataire.' },
    { id: 'deposit', title: 'Caution', text: 'Caution de 100 000 FCFA, conservée par Dohoun.' },
  ],
  acceptances: {
    owner: { at: '2026-12-02T15:00:00.000Z', by: 'Awa Kossou' },
    renter: { at: '2026-12-03T10:00:00.000Z' },
  },
  ...overrides,
});

describe('Contrat de location', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('montre le contrat figé, ses conditions, ses acceptations et le PDF', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ContractPage audience="renter" />, {
      replies: { [CONTRACT_PATH]: { status: 200, body: contract() } },
    });

    expect(await screen.findByRole('heading', { name: 'Contrat de location' })).toBeVisible();
    expect(screen.getByText('Accepté par les deux parties')).toBeVisible();
    expect(screen.getByText('Cotonou Auto Location, Cotonou, agence vérifiée')).toBeVisible();
    expect(screen.getByText('Représentée par Koffi Mensah')).toBeVisible();
    expect(screen.getByText('Toyota RAV4 2019, gris, RB 1234 BJ')).toBeVisible();
    expect(screen.getByText('200 km par jour, 1400 km inclus')).toBeVisible();
    expect(screen.getByText(/^100\s000 FCFA, conservée par Dohoun$/)).toBeVisible();
    expect(screen.getByRole('heading', { name: '2. Caution' })).toBeVisible();
    expect(screen.getByText(/, par Awa Kossou$/)).toBeVisible();
    expect(screen.getByText(`Empreinte SHA-256 : ${'a'.repeat(64)}`)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Télécharger le PDF' })).toHaveAttribute(
      'href',
      `/api/v1/bookings/${BOOKING_ID}/contract/pdf`,
    );
    expect(screen.getByRole('link', { name: 'La réservation' })).toHaveAttribute(
      'href',
      `/compte/reservations/${BOOKING_ID}`,
    );
  });

  it('montre au chauffeur le contrat sans montant', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ContractPage audience="driver" />, {
      replies: { [CONTRACT_PATH]: { status: 200, body: contract({ price: null, clauses: [] }) } },
    });
    expect(await screen.findByRole('heading', { name: 'Contrat de location' })).toBeVisible();
    expect(screen.queryByText(/FCFA/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Ma mission' })).toHaveAttribute(
      'href',
      `/compte/missions/${BOOKING_ID}`,
    );
  });

  it('présente un projet avant le paiement, sans PDF', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ContractPage audience="manager" />, {
      replies: {
        [CONTRACT_PATH]: {
          status: 200,
          body: contract({
            status: 'DRAFT',
            sha256: null,
            frozenAt: null,
            acceptances: { owner: { at: null, by: null }, renter: { at: null } },
          }),
        },
      },
    });
    expect(await screen.findByText('Projet de contrat')).toBeVisible();
    expect(screen.getByText(/Le loueur l’accepte en acceptant la demande/)).toBeVisible();
    expect(screen.getAllByText('Pas encore')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Télécharger le PDF' })).toBeNull();
  });

  it('explique l’absence de contrat', async () => {
    navigation.params = { id: BOOKING_ID };
    await renderWithUser(<ContractPage audience="renter" />, {
      replies: {
        [CONTRACT_PATH]: {
          status: 409,
          body: { statusCode: 409, error: 'Conflict', message: 'Pas de contrat.' },
        },
      },
    });
    expect(await screen.findByText(/Pas de contrat pour cette réservation/)).toBeVisible();
  });

  it('résume le contrat figé sur la réservation', async () => {
    await renderWithUser(<ContractCard bookingId={BOOKING_ID} audience="manager" />, {
      replies: {
        [CONTRACT_PATH]: [
          { status: 200, body: contract({ cancelledAt: '2026-12-05T08:00:00.000Z' }) },
        ],
      },
    });
    expect(await screen.findByRole('heading', { name: 'Contrat de location' })).toBeVisible();
    expect(screen.getByText(/Réservation annulée le/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Lire le contrat' })).toHaveAttribute(
      'href',
      `/compte/demandes/${BOOKING_ID}/contrat`,
    );
  });
});
