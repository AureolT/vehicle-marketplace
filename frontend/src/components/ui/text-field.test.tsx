import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TextField } from './text-field';

describe('TextField', () => {
  it('associe le libellé au champ', () => {
    render(<TextField label="Numéro de téléphone" type="tel" />);
    expect(screen.getByLabelText('Numéro de téléphone')).toHaveAttribute('type', 'tel');
  });

  it("relie le texte d'aide au champ", () => {
    render(<TextField label="Ville" hint="Exemple : Cotonou" />);
    const input = screen.getByLabelText('Ville');
    expect(input).toHaveAccessibleDescription('Exemple : Cotonou');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it("signale l'erreur aux technologies d'assistance", () => {
    render(<TextField label="E-mail" hint="Facultatif" error="Adresse invalide" />);
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Facultatif Adresse invalide');
    expect(input).toHaveClass('border-danger');
  });

  it('marque visuellement les champs obligatoires sans polluer le libellé', () => {
    render(<TextField label="Nom" required />);
    const input = screen.getByRole('textbox', { name: 'Nom' });
    expect(input).toBeRequired();
  });
});
