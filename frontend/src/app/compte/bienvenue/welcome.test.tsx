import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithUser } from '@/test/render-with-user';
import { Welcome } from './welcome';

describe('Que souhaitez-vous faire ?', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('propose les trois parcours après une inscription directe', async () => {
    await renderWithUser(<Welcome />);
    expect(screen.getByRole('heading', { name: 'Bienvenue, Aïcha !' })).toBeVisible();
    const links = within(screen.getByRole('list'))
      .getAllByRole('link')
      .map((link) => [link.querySelector('span')?.textContent, link.getAttribute('href')]);
    expect(links).toEqual([
      ['Louer un véhicule', '/'],
      ['Mettre mon véhicule en location', '/compte/profil#proprietaire'],
      ['Je représente une agence', '/compte/agences/nouvelle'],
    ]);
    expect(screen.getByRole('link', { name: 'Plus tard, aller à mon compte' })).toHaveAttribute(
      'href',
      '/compte',
    );
  });
});
