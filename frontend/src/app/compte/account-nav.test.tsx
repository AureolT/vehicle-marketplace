import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { AccountNav } from './account-nav';
import { AccountOverview } from './account-overview';

const agency = (id: string, name: string, myRoles: ('OWNER' | 'MANAGER' | 'DRIVER')[]) => ({
  id,
  name,
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'PENDING_VERIFICATION' as const,
  myRoles,
  createdAt: '2026-11-26T08:00:00.000Z',
});

const billCar = agency('0196a0f8-0000-7000-8000-000000000001', 'Bill car', ['OWNER', 'MANAGER']);
const autoPlus = agency('0196a0f8-0000-7000-8000-000000000002', 'Auto Plus', ['MANAGER']);

const tabs = () =>
  within(screen.getByRole('navigation', { name: 'Espace compte' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('Menu selon les rôles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ne montre aucun onglet d’agence à un locataire seul', async () => {
    await renderWithUser(<AccountNav />);
    expect(tabs()).toEqual(['Mon compte', 'Mes réservations', 'Avis', 'Profil', 'Notifications']);
  });

  it('indique le nombre de notifications non lues', async () => {
    await renderWithUser(<AccountNav />, {
      replies: {
        'GET /api/v1/notifications': {
          status: 200,
          body: { data: [], nextCursor: null, unreadCount: 2 },
        },
      },
    });
    expect(screen.getByRole('link', { name: 'Notifications 2 non lues' })).toBeInTheDocument();
  });

  it('montre l’espace de l’agence à son membre', async () => {
    navigation.pathname = `/compte/agences/${billCar.id}`;
    await renderWithUser(<AccountNav />, {
      replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [billCar] } },
    });
    expect(tabs()).toEqual([
      'Mon compte',
      'Mes réservations',
      'Demandes reçues',
      'Avis',
      'Profil',
      'Versements',
      'Notifications',
      'Bill car',
    ]);
    expect(screen.getByRole('link', { name: 'Bill car' })).toHaveAttribute('aria-current', 'page');
  });

  it('propose de choisir l’agence quand on en a plusieurs', async () => {
    await renderWithUser(<AccountNav />, {
      replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [billCar, autoPlus] } },
    });
    expect(tabs()).toEqual([
      'Mon compte',
      'Mes réservations',
      'Demandes reçues',
      'Avis',
      'Profil',
      'Versements',
      'Notifications',
      'Mes agences',
    ]);
  });

  it('montre les demandes reçues à un propriétaire particulier', async () => {
    navigation.pathname = '/compte/demandes/0196a0f8-0000-7000-8000-00000000b001';
    await renderWithUser(<AccountNav />, { user: { roles: ['RENTER', 'OWNER'] } });
    expect(tabs()).toEqual([
      'Mon compte',
      'Mes réservations',
      'Demandes reçues',
      'Avis',
      'Profil',
      'Mes véhicules',
      'Versements',
      'Notifications',
    ]);
    expect(screen.getByRole('link', { name: 'Demandes reçues' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('montre ses missions à un chauffeur, sans les demandes reçues', async () => {
    const drivers = agency('0196a0f8-0000-7000-8000-000000000003', 'Houénou Auto', ['DRIVER']);
    await renderWithUser(<AccountNav />, {
      replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [drivers] } },
    });
    expect(tabs()).toEqual([
      'Mon compte',
      'Mes réservations',
      'Mes missions',
      'Avis',
      'Profil',
      'Notifications',
      'Houénou Auto',
    ]);
  });

  it('affiche les rôles reçus en badges, et les liens discrets pour en obtenir d’autres', async () => {
    await renderWithUser(<AccountOverview />, {
      replies: { 'GET /api/v1/agencies/mine': { status: 200, body: [billCar] } },
    });
    const badges = within(screen.getByRole('list', { name: 'Vos rôles' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(badges).toEqual(['Locataire', 'Titulaire — Bill car', 'Gérant — Bill car']);
    expect(screen.getByRole('link', { name: 'Mettre mon véhicule en location' })).toHaveAttribute(
      'href',
      '/compte/profil#proprietaire',
    );
    expect(screen.getByRole('link', { name: 'Créer une agence' })).toHaveAttribute(
      'href',
      '/compte/agences/nouvelle',
    );
  });
});
