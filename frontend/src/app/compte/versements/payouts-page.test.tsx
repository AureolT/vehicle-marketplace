import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { receivesPayouts } from '@/lib/payments';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { PayoutsPage } from './payouts-page';

const payout = (overrides: Record<string, unknown> = {}) => ({
  id: '0196a0f8-0000-7000-8000-00000000e001',
  bookingId: '0196a0f8-0000-7000-8000-00000000b001',
  bookingReference: 'DH-7K3M9QX2',
  vehicle: 'Toyota RAV4',
  reason: 'LATE_CANCELLATION',
  status: 'SUCCEEDED',
  amount: 70_875,
  grossAmount: 78_750,
  commissionAmount: 7_875,
  withheldAmount: 0,
  feeAmount: 0,
  part: 1,
  network: 'MOOV',
  phone: '+229 01 95 •• •• 11',
  holdUntil: null,
  waitingFor: null,
  failure: null,
  createdAt: '2026-12-03T09:00:00.000Z',
  completedAt: '2026-12-03T09:05:00.000Z',
  ...overrides,
});

const list = {
  summary: { paidAmount: 70_875, pendingAmount: 141_750, debtAmount: 0 },
  payouts: [
    payout(),
    payout({
      id: '0196a0f8-0000-7000-8000-00000000e002',
      reason: 'DEPARTURE',
      status: 'WAITING',
      amount: 141_750,
      grossAmount: 157_500,
      commissionAmount: 15_750,
      network: null,
      phone: null,
      completedAt: null,
      waitingFor: 'PAYOUT_ACCOUNT',
    }),
  ],
};

describe('Versements', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('montre les totaux et l’historique, puis enregistre un compte après un code SMS', async () => {
    navigation.search = new URLSearchParams();
    const { calls } = await renderWithUser(<PayoutsPage />, {
      user: { roles: ['OWNER', 'RENTER'] },
      replies: {
        'GET /api/v1/payouts': { status: 200, body: list },
        'GET /api/v1/payouts/account': [
          { status: 200, body: { account: null, holdHours: 24, codePhone: '+229 01 97 •• •• 00' } },
          {
            status: 200,
            body: {
              account: {
                network: 'MOOV',
                phone: '+229 01 95 •• •• 11',
                holderName: 'Koffi Mensah',
                usableFrom: '2026-12-03T09:00:00.000Z',
                pending: false,
                createdAt: '2026-12-03T09:00:00.000Z',
              },
              holdHours: 24,
              codePhone: '+229 01 97 •• •• 00',
            },
          },
        ],
        'POST /api/v1/payouts/account/code': {
          status: 200,
          body: {
            message: 'Code envoyé au +229 01 97 •• •• 00.',
            expiresAt: '2026-12-03T09:10:00.000Z',
          },
        },
        'PUT /api/v1/payouts/account': {
          status: 200,
          body: {
            network: 'MOOV',
            phone: '+229 01 95 •• •• 11',
            holderName: 'Koffi Mensah',
            usableFrom: '2026-12-03T09:00:00.000Z',
            pending: false,
            createdAt: '2026-12-03T09:00:00.000Z',
          },
        },
      },
    });

    expect(await screen.findByText(/Toyota RAV4 · Annulation tardive/)).toBeVisible();
    expect(screen.getAllByText(/70\s875 FCFA/).length).toBeGreaterThan(0);
    expect(screen.getByText(/commission 7\s875 FCFA/)).toBeVisible();
    expect(screen.getByText('En attente de votre compte de versement')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un compte de versement' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Moov Money' }));
    fireEvent.change(screen.getByLabelText(/^Numéro qui recevra les versements/), {
      target: { value: '0195000011' },
    });
    fireEvent.change(screen.getByLabelText(/^Nom du titulaire/), {
      target: { value: 'Koffi Mensah' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    const code = await screen.findByLabelText(/^Code reçu par SMS/);
    expect(screen.getByText('Code envoyé au +229 01 97 •• •• 00.')).toBeVisible();
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));

    expect(await screen.findByText('Au nom de Koffi Mensah')).toBeVisible();
    expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({
      network: 'MOOV',
      phone: '+2290195000011',
      holderName: 'Koffi Mensah',
      code: '123456',
    });
  });

  it('montre le refus de l’API quand le code est faux', async () => {
    navigation.search = new URLSearchParams();
    await renderWithUser(<PayoutsPage />, {
      user: { roles: ['OWNER', 'RENTER'] },
      replies: {
        'GET /api/v1/payouts': { status: 200, body: { ...list, payouts: [] } },
        'GET /api/v1/payouts/account': {
          status: 200,
          body: { account: null, holdHours: 24, codePhone: null },
        },
        'POST /api/v1/payouts/account/code': {
          status: 200,
          body: { message: 'Code envoyé.', expiresAt: '2026-12-03T09:10:00.000Z' },
        },
        'PUT /api/v1/payouts/account': {
          status: 400,
          body: { statusCode: 400, message: 'Code invalide ou expiré.' },
        },
      },
    });
    expect(await screen.findByText(/Aucun versement pour l’instant/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un compte de versement' }));
    fireEvent.change(screen.getByLabelText(/^Numéro qui recevra les versements/), {
      target: { value: '0195000011' },
    });
    fireEvent.change(screen.getByLabelText(/^Nom du titulaire/), {
      target: { value: 'Koffi Mensah' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code' }));
    fireEvent.change(await screen.findByLabelText(/^Code reçu par SMS/), {
      target: { value: '000000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le compte' }));
    await waitFor(() => expect(screen.getByText('Code invalide ou expiré.')).toBeVisible());
  });

  it('n’est proposé qu’aux propriétaires et aux titulaires d’agence', () => {
    expect(receivesPayouts(['RENTER', 'OWNER'], [])).toBe(true);
    expect(receivesPayouts(['RENTER'], [{ myRoles: ['OWNER'] }])).toBe(true);
    expect(receivesPayouts(['RENTER'], [{ myRoles: ['MANAGER'] }, { myRoles: ['DRIVER'] }])).toBe(
      false,
    );
  });
});
