import { TextField } from '@/components/ui/text-field';

export function CodeField({ error }: { error?: string }) {
  return (
    <TextField
      label="Code reçu par SMS"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{6}"
      maxLength={6}
      placeholder="6 chiffres"
      required
      error={error}
    />
  );
}

export function PhoneField({ error, defaultValue }: { error?: string; defaultValue?: string }) {
  return (
    <TextField
      label="Numéro de téléphone"
      name="phone"
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="01 97 00 00 00"
      hint="Un code de vérification vous sera envoyé par SMS."
      defaultValue={defaultValue}
      required
      error={error}
    />
  );
}
