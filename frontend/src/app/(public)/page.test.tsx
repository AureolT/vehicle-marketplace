import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api/server', () => ({
  loadCities: vi.fn(async () => []),
  serverApi: { GET: vi.fn(async () => ({ data: undefined })) },
}));

const { default: HomePage } = await import('./page');

describe("Page d'accueil", () => {
  it('affiche le titre principal', () => {
    render(<HomePage />);
    expect(
      screen.getByRole('heading', { level: 1, name: /louez un véhicule en toute confiance/i }),
    ).toBeInTheDocument();
  });

  it('présente les trois engagements de confiance', () => {
    render(<HomePage />);
    const section = screen.getByRole('region', { name: 'Nos engagements' });
    expect(within(section).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(section).getByRole('heading', { name: 'Identités vérifiées' }),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole('heading', { name: 'Véhicules contrôlés' }),
    ).toBeInTheDocument();
    expect(within(section).getByRole('heading', { name: 'Paiement sécurisé' })).toBeInTheDocument();
  });

  it('explique les quatre étapes et invite les propriétaires', () => {
    render(<HomePage />);
    const steps = screen.getByRole('region', { name: 'Comment ça marche' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Mettre mon véhicule en location' })).toHaveAttribute(
      'href',
      '/compte/profil#proprietaire',
    );
  });
});
