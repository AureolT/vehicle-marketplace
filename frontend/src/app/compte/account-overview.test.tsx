import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CurrentUserProvider } from '@/lib/current-user';
import { mockApi } from '@/test/api-mock';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { renderWithUser } from '@/test/render-with-user';
import { AccountOverview } from './account-overview';

describe('Page compte', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('propose d’ajouter un numéro quand il manque, sans l’exiger', async () => {
    await renderWithUser(<AccountOverview />, { user: { phone: null, phoneVerified: false } });
    expect(screen.getByText('Aucun numéro')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ajouter mon numéro' })).toHaveAttribute(
      'href',
      '/compte/profil#telephone',
    );
    expect(screen.queryByLabelText(/Code reçu par SMS/)).toBeNull();
  });

  it('propose de vérifier un numéro enregistré mais pas encore vérifié', async () => {
    await renderWithUser(<AccountOverview />, {
      user: { phoneVerified: false, emailVerified: true },
    });
    expect(screen.getByRole('link', { name: 'Vérifier mon numéro' })).toBeVisible();
    expect(screen.getByText('Non vérifié')).toBeVisible();
  });

  it('renvoie vers la connexion sans session, en mémorisant la page demandée', async () => {
    navigation.pathname = '/compte/agences';
    mockApi({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { statusCode: 401, error: 'Unauthorized', message: 'Authentification requise.' },
      },
    });
    renderWithToasts(
      <CurrentUserProvider>
        <AccountOverview />
      </CurrentUserProvider>,
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/connexion?suite=%2Fcompte%2Fagences'),
    );
  });
});

describe('Retour après connexion depuis une réservation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('envoie vers l’inscription en gardant les dates de la réservation', async () => {
    navigation.pathname = '/compte/reserver/0196a0f8-0000-7000-8000-00000000a001';
    navigation.search = new URLSearchParams('debut=2026-12-12&fin=2026-12-18&chauffeur=avec');
    mockApi({
      'GET /api/v1/auth/me': {
        status: 401,
        body: { statusCode: 401, error: 'Unauthorized', message: 'Authentification requise.' },
      },
    });
    renderWithToasts(
      <CurrentUserProvider>
        <AccountOverview />
      </CurrentUserProvider>,
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        `/inscription?suite=${encodeURIComponent(
          '/compte/reserver/0196a0f8-0000-7000-8000-00000000a001?debut=2026-12-12&fin=2026-12-18&chauffeur=avec',
        )}`,
      ),
    );
  });
});
