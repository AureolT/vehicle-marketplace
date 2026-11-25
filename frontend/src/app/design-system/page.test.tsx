import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import DesignSystemPage from './page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('Page design system', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('présente les composants en développement', () => {
    vi.stubEnv('NODE_ENV', 'development');
    render(<DesignSystemPage />);
    expect(screen.getByRole('heading', { level: 2, name: 'Boutons' })).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
  });

  it("n'est pas accessible en production", () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => DesignSystemPage()).toThrow('NEXT_NOT_FOUND');
  });
});
