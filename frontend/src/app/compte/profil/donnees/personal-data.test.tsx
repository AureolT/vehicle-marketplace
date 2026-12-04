import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataExport, PersonalDataStatus } from '@/lib/personal-data';
import { mockApi } from '@/test/api-mock';
import { router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { PersonalData } from './personal-data';

const EXPORT_ID = '0196a0f8-0000-7000-8000-00000000e001';

const status = (overrides: Partial<PersonalDataStatus> = {}): PersonalDataStatus => ({
  latestExport: null,
  deletion: { allowed: true, blockers: [], confirmation: 'PASSWORD', erasureDays: 30 },
  ...overrides,
});

const exported = (overrides: Partial<DataExport> = {}): DataExport => ({
  id: EXPORT_ID,
  status: 'PENDING',
  createdAt: '2026-12-04T09:00:00.000Z',
  readyAt: null,
  expiresAt: null,
  size: null,
  ...overrides,
});

describe('Mes données', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('demande une copie, puis la dit en préparation', async () => {
    const { calls } = mockApi({
      'GET /api/v1/users/me/data': { status: 200, body: status() },
      'POST /api/v1/users/me/data/exports': { status: 202, body: exported() },
    });
    renderWithToasts(<PersonalData />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Demander une copie de mes données' }),
    );
    expect(await screen.findByText(/Copie en préparation depuis le/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Demander/ })).toBeNull();
    expect(calls.some((call) => call.method === 'POST')).toBe(true);
  });

  it('télécharge une copie prête par un lien signé', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    mockApi({
      'GET /api/v1/users/me/data': {
        status: 200,
        body: status({
          latestExport: exported({
            status: 'READY',
            readyAt: '2026-12-04T09:05:00.000Z',
            expiresAt: '2026-12-11T09:05:00.000Z',
            size: 3_250_000,
          }),
        }),
      },
      [`GET /api/v1/users/me/data/exports/${EXPORT_ID}/link`]: {
        status: 200,
        body: {
          url: 'https://stockage.example/archive.zip?sig=1',
          expiresAt: '2026-12-04T10:00:00Z',
        },
      },
    });
    renderWithToasts(<PersonalData />);
    expect(await screen.findByText(/3,1 Mo/)).toBeVisible();
    expect(screen.getByText(/Disponible jusqu’au 11 décembre 2026/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger ma copie' }));
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('https://stockage.example/archive.zip?sig=1'),
    );
  });

  it('dit ce qui bloque la suppression, sans la proposer', async () => {
    mockApi({
      'GET /api/v1/users/me/data': {
        status: 200,
        body: status({
          deletion: {
            allowed: false,
            blockers: [{ code: 'BOOKINGS', message: 'une réservation est en cours' }],
            confirmation: 'PASSWORD',
            erasureDays: 30,
          },
        }),
      },
    });
    renderWithToasts(<PersonalData />);
    expect(await screen.findByText('une réservation est en cours')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Supprimer mon compte' })).toBeNull();
  });

  it('supprime le compte après le mot de passe, puis revient à l’accueil', async () => {
    const { calls } = mockApi({
      'GET /api/v1/users/me/data': { status: 200, body: status() },
      'POST /api/v1/users/me/data/deletion': [
        {
          status: 400,
          body: { statusCode: 400, error: 'Bad Request', message: 'Mot de passe incorrect.' },
        },
        { status: 200, body: { erasureAfter: '2027-01-03T10:00:00.000Z' } },
      ],
    });
    renderWithToasts(<PersonalData />);
    expect(await screen.findByText(/Nom, e-mail, téléphone et mot de passe/)).toBeVisible();
    expect(screen.getByText(/Réservations, paiements et virements, 10 ans/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer mon compte' }));
    fireEvent.change(screen.getByLabelText(/Mot de passe/), { target: { value: 'faux' } });
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }));
    expect(await screen.findByText('Mot de passe incorrect.')).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Mot de passe/), {
      target: { value: 'MonVoyage2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/'));
    expect(screen.getByText(/Votre compte est supprimé/)).toBeVisible();
    expect(calls.at(-1)?.body).toEqual({ password: 'MonVoyage2026!' });
  });

  it('confirme par un code e-mail un compte Google sans mot de passe', async () => {
    const { calls } = mockApi({
      'GET /api/v1/users/me/data': {
        status: 200,
        body: status({
          deletion: { allowed: true, blockers: [], confirmation: 'EMAIL_CODE', erasureDays: 30 },
        }),
      },
      'POST /api/v1/users/me/data/deletion/request-code': {
        status: 202,
        body: { message: 'Un code vient d’être envoyé à aicha@gmail.com.' },
      },
      'POST /api/v1/users/me/data/deletion': {
        status: 200,
        body: { erasureAfter: '2027-01-03T10:00:00.000Z' },
      },
    });
    renderWithToasts(<PersonalData />);
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer mon compte' }));
    expect(screen.queryByLabelText(/Mot de passe/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Recevoir un code par e-mail' }));
    expect(await screen.findByText('Un code vient d’être envoyé à aicha@gmail.com.')).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Code reçu par e-mail/), {
      target: { value: '482915' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer définitivement mon compte' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/'));
    expect(calls.at(-1)?.body).toEqual({ code: '482915' });
  });
});
