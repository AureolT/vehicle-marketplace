import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Logo } from './logo';

describe('Logo', () => {
  it('expose le nom de la marque comme image accessible', () => {
    render(<Logo className="text-h1" />);
    const logo = screen.getByRole('img', { name: 'Dohoun' });
    expect(logo).toHaveClass('text-brand', 'text-h1');
  });
});
