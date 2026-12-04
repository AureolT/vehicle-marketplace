import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BetaNotice } from './beta-banner';

describe('Bandeau de la bêta', () => {
  it('annonce la bêta et donne l’adresse de contact', () => {
    render(<BetaNotice contactEmail="beta@dohoun.bj" />);
    expect(screen.getByRole('complementary', { name: 'Bêta' })).toHaveTextContent(
      'Bêta privée · Dohoun est en test à Cotonou, sur invitation.',
    );
    expect(screen.getByRole('link', { name: 'beta@dohoun.bj' })).toHaveAttribute(
      'href',
      'mailto:beta@dohoun.bj',
    );
  });

  it('reste discret sans adresse de contact', () => {
    render(<BetaNotice contactEmail={null} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
