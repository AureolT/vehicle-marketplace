import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCity, AdminUser, AdminUserDetail, AdminVehicle } from '@/lib/admin';
import { navigation, router } from '@/test/navigation';
import { renderWithUser, testUser } from '@/test/render-with-user';
import { VehicleModeration } from '../annonces/vehicle-moderation';
import { AuditLog } from '../journal/audit-log';
import { SettingsList } from '../reglages/settings-list';
import { CityManager } from '../villes/city-manager';
import { AccountDetail } from './[id]/account-detail';
import { AccountSearch } from './account-search';

const admin = { roles: ['ADMIN' as const] };
const USER_ID = '0196a0f8-0000-7000-8000-00000000u001';
const VEHICLE_ID = '0196a0f8-0000-7000-8000-00000000v001';

const account = (overrides: Partial<AdminUser> = {}): AdminUser => ({
  id: USER_ID,
  phone: '+2290197000001',
  phoneVerified: true,
  email: 'koffi@example.com',
  emailVerified: true,
  firstName: 'Koffi',
  lastName: 'Mensah',
  roles: ['RENTER', 'OWNER'],
  hasPassword: true,
  createdAt: '2026-10-01T10:00:00.000Z',
  status: 'ACTIVE',
  suspendedAt: null,
  suspensionReason: null,
  deletionRequestedAt: null,
  erasedAt: null,
  ...overrides,
});

const detail = (overrides: Partial<AdminUserDetail> = {}): AdminUserDetail => ({
  ...account(),
  verification: { identity: 'APPROVED', driverLicense: null },
  agencies: [],
  bookings: {
    asRenter: { active: 0, completed: 2, total: 2 },
    asOwner: { active: 1, completed: 5, total: 7 },
  },
  ownerCancellations90Days: 1,
  vehicles: { PUBLISHED: 2, ARCHIVED: 0 },
  disputes: [
    {
      id: '0196a0f8-0000-7000-8000-00000000d001',
      reference: 'LIT-7Q2K9M',
      bookingReference: 'DH-7K3M9QX2',
      reason: 'DEPOSIT',
      status: 'RESOLVED',
      openedBy: 'RENTER',
      createdAt: '2026-11-20T10:00:00.000Z',
    },
  ],
  reports: { onTheirReviews: 1, made: 0 },
  ...overrides,
});

const vehicle = (overrides: Partial<AdminVehicle> = {}): AdminVehicle => ({
  id: VEHICLE_ID,
  status: 'PUBLISHED',
  make: 'Toyota',
  model: 'RAV4',
  year: 2019,
  registrationNumber: 'AB 1234 RB',
  city: 'Cotonou',
  dailyPrice: 25_000,
  publisher: { kind: 'OWNER', id: USER_ID, name: 'Koffi Mensah' },
  publishedAt: '2026-11-01T10:00:00.000Z',
  suspendedAt: null,
  suspensionReason: null,
  suspendedByOperator: false,
  bookings: 3,
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

const city = (n: number, name: string, overrides: Partial<AdminCity> = {}): AdminCity => ({
  id: `0196a0f8-0000-7000-8000-0000000c000${n}`,
  countryCode: 'BJ',
  name,
  slug: name.toLowerCase(),
  active: true,
  position: n,
  publishedVehicles: n,
  ...overrides,
});

describe('Administration : comptes', () => {
  beforeEach(() => {
    navigation.params = { id: USER_ID };
  });
  afterEach(() => vi.unstubAllGlobals());

  it('recherche un compte et charge la suite', async () => {
    const api = await renderWithUser(<AccountSearch />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/users': [
          { status: 200, body: { data: [account()], nextCursor: null } },
          {
            status: 200,
            body: {
              data: [account({ status: 'SUSPENDED' })],
              nextCursor: '0196a0f8-0000-7000-8000-00000000u000',
            },
          },
          {
            status: 200,
            body: {
              data: [account({ id: '0196a0f8-0000-7000-8000-00000000u009', firstName: 'Afi' })],
              nextCursor: null,
            },
          },
        ],
      },
    });
    expect(await screen.findByRole('link', { name: /Koffi Mensah/ })).toHaveAttribute(
      'href',
      `/compte/administration/comptes/${USER_ID}`,
    );

    fireEvent.change(screen.getByLabelText('Rechercher un compte'), { target: { value: 'k' } });
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    expect(screen.getByText('Saisissez 2 caractères au moins.')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Rechercher un compte'), {
      target: { value: 'koffi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher' }));
    expect(await screen.findByText('Résultats pour « koffi »')).toBeVisible();
    expect(screen.getByText('Suspendu')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Afficher plus' }));
    expect(await screen.findByRole('link', { name: /Afi Mensah/ })).toBeVisible();

    const searches = api.calls.filter((call) => call.path === '/api/v1/admin/users');
    expect(searches[1]?.query).toContain('search=koffi');
    expect(searches[2]?.query).toContain('cursor=0196a0f8-0000-7000-8000-00000000u000');
  });

  it('montre la fiche et suspend le compte avec un motif', async () => {
    const api = await renderWithUser(<AccountDetail />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/users/${USER_ID}`]: { status: 200, body: detail() },
        [`PATCH /api/v1/admin/users/${USER_ID}/status`]: {
          status: 200,
          body: account({
            status: 'SUSPENDED',
            suspendedAt: '2026-12-03T10:00:00.000Z',
            suspensionReason: 'Fraude au paiement signalée',
          }),
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Koffi Mensah' })).toBeVisible();
    expect(screen.getByText('Pièce d’identité').nextSibling).toHaveTextContent('Vérifiée');
    expect(screen.getByText('Permis').nextSibling).toHaveTextContent('Jamais envoyée');
    expect(screen.getByText('Réservations comme propriétaire').nextSibling).toHaveTextContent(
      '7 au total · 1 en cours · 5 terminées',
    );
    expect(screen.getByText('Annonces').nextSibling).toHaveTextContent('2 publiée');
    expect(screen.getByRole('link', { name: 'LIT-7Q2K9M' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ses actions au journal d’audit' })).toHaveAttribute(
      'href',
      `/compte/administration/journal?actorId=${USER_ID}`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Suspendre' }));
    expect(screen.getByText(/Ses sessions sont fermées/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre le compte' }));
    expect(await screen.findByText('Motif de 3 caractères au moins.')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Motif de la suspension, envoyé au compte'), {
      target: { value: 'Fraude au paiement signalée' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre le compte' }));
    expect(await screen.findByText('Compte suspendu.')).toBeVisible();
    expect(screen.getByText(/« Fraude au paiement signalée »/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Réactiver' })).toBeVisible();
    expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      status: 'SUSPENDED',
      reason: 'Fraude au paiement signalée',
    });
  });

  it('ne propose pas de modifier son propre compte', async () => {
    navigation.params = { id: testUser.id };
    await renderWithUser(<AccountDetail />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/users/${testUser.id}`]: {
          status: 200,
          body: detail({ id: testUser.id }),
        },
      },
    });
    expect(
      await screen.findByText('Vous ne pouvez pas modifier votre propre compte.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Suspendre' })).toBeNull();
  });
});

describe('Administration : annonces', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('suspend une annonce, puis la rétablit sans la republier si un document a expiré', async () => {
    const suspended = vehicle({
      status: 'SUSPENDED',
      suspendedByOperator: true,
      suspendedAt: '2026-12-03T10:00:00.000Z',
      suspensionReason: 'Photos d’un autre véhicule',
    });
    const api = await renderWithUser(<VehicleModeration />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/vehicles': [
          { status: 200, body: { data: [vehicle()], page: 1, pageSize: 20, total: 1 } },
          { status: 200, body: { data: [vehicle()], page: 1, pageSize: 20, total: 1 } },
        ],
        [`POST /api/v1/admin/vehicles/${VEHICLE_ID}/suspend`]: { status: 200, body: suspended },
        [`POST /api/v1/admin/vehicles/${VEHICLE_ID}/reinstate`]: {
          status: 200,
          body: {
            ...suspended,
            suspendedByOperator: false,
            suspensionReason: 'L’assurance a expiré le 1 décembre 2026',
          },
        },
      },
    });
    const row = within(await screen.findByRole('list', { name: 'Annonces' }));
    expect(row.getByRole('link', { name: 'Toyota RAV4 2019' })).toHaveAttribute(
      'href',
      `/vehicules/${VEHICLE_ID}`,
    );
    expect(row.getByText(/AB 1234 RB · Cotonou · 25\s000\sFCFA par jour/)).toBeVisible();

    fireEvent.click(row.getByRole('button', { name: 'Suspendre' }));
    fireEvent.change(screen.getByLabelText('Motif, montré au loueur'), {
      target: { value: 'Photos d’un autre véhicule' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre l’annonce' }));
    expect(await screen.findByText('Annonce suspendue.')).toBeVisible();
    expect(
      screen.getByText(/Suspendue par l’équipe le .* « Photos d’un autre véhicule »/),
    ).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }));
    fireEvent.change(screen.getByLabelText('Motif du rétablissement'), {
      target: { value: 'Photos remplacées' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir l’annonce' }));
    expect(
      await screen.findByText('Suspension levée : l’annonce attend des documents à jour.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Rétablir' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'SUSPENDED' } });
    await waitFor(() =>
      expect(
        api.calls.filter((call) => call.path === '/api/v1/admin/vehicles').at(-1)?.query,
      ).toContain('status=SUSPENDED'),
    );
  });
});

describe('Administration : villes, réglages et journal', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ajoute, renomme, masque et ordonne les villes', async () => {
    const cotonou = city(1, 'Cotonou');
    const parakou = city(2, 'Parakou');
    const api = await renderWithUser(<CityManager />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/cities': { status: 200, body: [cotonou, parakou] },
        'POST /api/v1/admin/cities': [
          {
            status: 409,
            body: { statusCode: 409, message: 'Cette ville existe déjà dans ce pays.' },
          },
          { status: 201, body: city(3, 'Lokossa', { publishedVehicles: 0 }) },
        ],
        [`PATCH /api/v1/admin/cities/${parakou.id}`]: [
          { status: 200, body: { ...parakou, active: false } },
          { status: 200, body: { ...parakou, active: false, name: 'Parakou centre' } },
        ],
        'PUT /api/v1/admin/cities/order': {
          status: 200,
          body: [
            { ...parakou, position: 1, active: false, name: 'Parakou centre' },
            { ...cotonou, position: 2 },
            city(3, 'Lokossa', { publishedVehicles: 0 }),
          ],
        },
      },
    });
    const list = within(await screen.findByRole('list', { name: 'Villes' }));
    expect(list.getByText('1. Cotonou')).toBeVisible();

    fireEvent.change(screen.getByLabelText('Nouvelle ville'), { target: { value: 'Cotonou' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText('Cette ville existe déjà dans ce pays.')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Nouvelle ville'), { target: { value: 'Lokossa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await list.findByText('3. Lokossa')).toBeVisible();

    fireEvent.click(list.getAllByRole('button', { name: 'Masquer' })[1]!);
    expect(await screen.findByText('Parakou masquée.')).toBeVisible();
    expect(list.getByText('Masquée')).toBeVisible();

    fireEvent.click(list.getAllByRole('button', { name: 'Renommer' })[1]!);
    fireEvent.change(screen.getByLabelText('Nom de Parakou'), {
      target: { value: 'Parakou centre' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await list.findByText('2. Parakou centre')).toBeVisible();

    expect(list.getByRole('button', { name: 'Monter Cotonou' })).toBeDisabled();
    fireEvent.click(list.getByRole('button', { name: 'Monter Parakou centre' }));
    expect(await list.findByText('1. Parakou centre')).toBeVisible();
    expect(api.calls.find((call) => call.method === 'PUT')?.body).toEqual({
      countryCode: 'BJ',
      ids: [parakou.id, cotonou.id, city(3, 'Lokossa').id],
    });
  });

  it('montre les réglages par groupe, en lecture seule', async () => {
    await renderWithUser(<SettingsList />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/settings': {
          status: 200,
          body: [
            {
              key: 'COMMISSION_RATE_BPS',
              group: 'Argent',
              label: 'Commission',
              value: '10',
              unit: '%',
            },
            {
              key: 'PAYMENT_CARD_ENABLED',
              group: 'Argent',
              label: 'Carte proposée',
              value: 'false',
              unit: null,
            },
            {
              key: 'DISPUTE_WINDOW_DAYS',
              group: 'Litiges',
              label: 'Délai pour ouvrir un litige',
              value: '7',
              unit: 'jours',
            },
          ],
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Argent' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Litiges' })).toBeVisible();
    expect(screen.getByText('10 %')).toBeVisible();
    expect(screen.getByText('Non')).toBeVisible();
    expect(screen.getByText('7 jours')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('filtre le journal depuis l’adresse et met les filtres dans l’adresse', async () => {
    navigation.pathname = '/compte/administration/journal';
    navigation.search = new URLSearchParams('reference=LIT-7Q2K9M');
    const api = await renderWithUser(<AuditLog />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/audit': {
          status: 200,
          body: {
            data: [
              {
                id: '0196a0f8-0000-7000-8000-0000000e0001',
                action: 'dispute.resolved',
                actorId: '0196a0f8-0000-7000-8000-00000000u002',
                actor: 'Awa Admin',
                targetType: 'dispute',
                targetId: '0196a0f8-0000-7000-8000-00000000d001',
                ipAddress: '127.0.0.1',
                metadata: { depositToOwnerAmount: 25000 },
                createdAt: '2026-12-21T10:00:00.000Z',
              },
            ],
            page: 1,
            pageSize: 50,
            total: 1,
          },
        },
      },
    });
    expect(await screen.findByText('dispute.resolved')).toBeVisible();
    expect(screen.getByText(/Par Awa Admin · dispute/)).toBeVisible();
    expect(screen.getByText('Détails')).toBeVisible();
    expect(screen.getByLabelText('Référence')).toHaveValue('LIT-7Q2K9M');
    expect(api.calls[api.calls.length - 1]?.query).toContain('reference=LIT-7Q2K9M');

    fireEvent.change(screen.getByLabelText('Type d’action'), { target: { value: 'dispute.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrer' }));
    expect(router.push).toHaveBeenCalledWith(
      '/compte/administration/journal?reference=LIT-7Q2K9M&action=dispute.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(router.push).toHaveBeenLastCalledWith('/compte/administration/journal');
  });
});

describe('Administration : données personnelles d’un compte', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    navigation.params = { id: USER_ID };
  });

  it('prépare une copie et supprime le compte à la demande de la personne', async () => {
    const deleted = detail({ status: 'DELETED', deletionRequestedAt: '2026-12-04T10:00:00.000Z' });
    const api = await renderWithUser(<AccountDetail />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/users/${USER_ID}`]: [
          { status: 200, body: detail() },
          { status: 200, body: deleted },
        ],
        [`POST /api/v1/admin/users/${USER_ID}/data-export`]: {
          status: 202,
          body: {
            id: '0196a0f8-0000-7000-8000-00000000e001',
            status: 'PENDING',
            createdAt: '2026-12-04T10:00:00.000Z',
            readyAt: null,
            expiresAt: null,
            size: null,
          },
        },
        [`POST /api/v1/admin/users/${USER_ID}/deletion`]: {
          status: 200,
          body: { erasureAfter: '2027-01-03T10:00:00.000Z' },
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Préparer une copie des données' }));
    expect(await screen.findByText(/Copie demandée/)).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Supprimer à sa demande' }));
    fireEvent.change(
      screen.getByLabelText('Comment la demande a été reçue et l’identité vérifiée'),
      { target: { value: 'E-mail du 4 décembre, identité vérifiée par appel' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le compte' }));
    expect(await screen.findByRole('button', { name: 'Annuler la suppression' })).toBeVisible();
    expect(screen.getByText(/Suppression demandée le/)).toBeVisible();
    expect(
      api.calls.find((call) => call.path === `/api/v1/admin/users/${USER_ID}/deletion`)?.body,
    ).toEqual({ reason: 'E-mail du 4 décembre, identité vérifiée par appel' });
  });

  it('annule une suppression tant que l’effacement n’a pas eu lieu', async () => {
    await renderWithUser(<AccountDetail />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/users/${USER_ID}`]: [
          {
            status: 200,
            body: detail({ status: 'DELETED', deletionRequestedAt: '2026-12-04T10:00:00.000Z' }),
          },
          { status: 200, body: detail() },
        ],
        [`POST /api/v1/admin/users/${USER_ID}/deletion/cancel`]: { status: 204 },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler la suppression' }));
    expect(await screen.findByText(/Suppression annulée/)).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Suspendre' })).toBeVisible();
  });

  it('ne propose rien pour un compte déjà effacé', async () => {
    await renderWithUser(<AccountDetail />, {
      user: admin,
      replies: {
        [`GET /api/v1/admin/users/${USER_ID}`]: {
          status: 200,
          body: detail({
            status: 'DELETED',
            deletionRequestedAt: '2026-11-01T10:00:00.000Z',
            erasedAt: '2026-12-01T03:30:00.000Z',
          }),
        },
      },
    });
    expect(await screen.findByText(/données personnelles effacées le/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Annuler la suppression' })).toBeNull();
  });
});
