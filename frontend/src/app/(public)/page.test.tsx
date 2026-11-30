import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import HomePage from './page';

describe("Page d'accueil", () => {
  it('affiche le titre principal', () => {
    render(<HomePage />);
    expect(
      screen.getByRole('heading', { level: 1, name: /louez un véhicule en toute confiance/i }),
    ).toBeInTheDocument();
  });

  it('présente les trois engagements de confiance', () => {
    render(<HomePage />);
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(list).getByRole('heading', { name: 'Identités vérifiées' })).toBeInTheDocument();
    expect(within(list).getByRole('heading', { name: 'Véhicules contrôlés' })).toBeInTheDocument();
    expect(within(list).getByRole('heading', { name: 'Paiement sécurisé' })).toBeInTheDocument();
  });
});
