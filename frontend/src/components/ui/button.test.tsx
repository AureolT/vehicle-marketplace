import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Button } from './button';

describe('Button', () => {
  it('est un bouton de type « button » par défaut, avec le style principal', () => {
    render(<Button>Réserver</Button>);
    const button = screen.getByRole('button', { name: 'Réserver' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('bg-brand', 'text-on-brand', 'h-12');
  });

  it('applique la variante et la taille demandées', () => {
    render(
      <Button variant="secondary" size="sm" fullWidth>
        Annuler
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveClass(
      'border-strong',
      'bg-surface',
      'h-10',
      'w-full',
    );
  });

  it('déclenche onClick quand il est actif', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Valider</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('se désactive et signale le chargement', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Paiement
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Paiement' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
