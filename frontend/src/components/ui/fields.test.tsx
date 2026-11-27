import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmailField, INVALID_EMAIL } from './email-field';
import { DIGITS_ONLY, PhoneInput } from './phone-input';

function renderPhone(defaultValue?: string) {
  const { container } = render(
    <PhoneInput label="Numéro de téléphone" name="phone" required defaultValue={defaultValue} />,
  );
  const hidden = () => (container.querySelector('input[name="phone"]') as HTMLInputElement).value;
  return { input: screen.getByLabelText(/Numéro de téléphone/), hidden };
}

describe('Champ téléphone', () => {
  it('propose le Bénin (+229) par défaut et envoie le numéro au format international', () => {
    const { input, hidden } = renderPhone();
    expect(screen.getByRole('combobox', { name: /Indicatif du pays/ })).toHaveValue('BJ');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAttribute('autocomplete', 'tel-national');
    fireEvent.change(input, { target: { value: '01 97 00 00 00' } });
    expect(hidden()).toBe('+2290197000000');
  });

  it('refuse les lettres et les symboles dès la frappe', () => {
    const { input, hidden } = renderPhone();
    fireEvent.change(input, { target: { value: '0197' } });
    fireEvent.change(input, { target: { value: '0197a' } });
    expect(input).toHaveValue('0197');
    expect(input).toHaveAccessibleDescription(DIGITS_ONLY);
    fireEvent.change(input, { target: { value: '+0197' } });
    expect(hidden()).toBe('+2290197');
  });

  it('signale à la sortie du champ un numéro trop court ou absent', () => {
    const { input } = renderPhone();
    fireEvent.blur(input);
    expect(input).toHaveAccessibleDescription('Saisissez un numéro de téléphone.');
    fireEvent.change(input, { target: { value: '0197' } });
    fireEvent.blur(input);
    expect(input).toHaveAccessibleDescription('Ce numéro n’est pas valide pour le pays choisi.');
    fireEvent.change(input, { target: { value: '0197000000' } });
    fireEvent.blur(input);
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('change d’indicatif', () => {
    const { input, hidden } = renderPhone();
    fireEvent.change(screen.getByRole('combobox', { name: /Indicatif du pays/ }), {
      target: { value: 'FR' },
    });
    fireEvent.change(input, { target: { value: '612345678' } });
    expect(hidden()).toBe('+33612345678');
  });

  it('reprend un numéro existant', () => {
    const { input, hidden } = renderPhone('+2290121300000');
    expect(input).toHaveValue('0121300000');
    expect(hidden()).toBe('+2290121300000');
  });
});

describe('Champ e-mail', () => {
  it('signale une adresse mal formée à la sortie du champ', () => {
    render(<EmailField label="E-mail" name="email" />);
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('type', 'email');
    fireEvent.change(input, { target: { value: 'aicha@' } });
    fireEvent.blur(input);
    expect(input).toHaveAccessibleDescription(INVALID_EMAIL);
    fireEvent.change(input, { target: { value: 'aicha@example.bj' } });
    expect(input).not.toHaveAttribute('aria-invalid');
  });
});
