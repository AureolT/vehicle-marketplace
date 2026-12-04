'use client';

import {
  type CountryCode,
  getCountryCallingCode,
  isValidPhoneNumber,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/min';
import { useId, useState } from 'react';
import { cx } from '@/lib/cx';

const COUNTRIES: { code: CountryCode; name: string }[] = [
  { code: 'BJ', name: 'Bénin' },
  { code: 'TG', name: 'Togo' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'NE', name: 'Niger' },
  { code: 'BF', name: 'Burkina Faso' },
  { code: 'CI', name: 'Côte d’Ivoire' },
  { code: 'GH', name: 'Ghana' },
  { code: 'SN', name: 'Sénégal' },
  { code: 'CM', name: 'Cameroun' },
  { code: 'FR', name: 'France' },
  { code: 'BE', name: 'Belgique' },
  { code: 'CA', name: 'Canada' },
  { code: 'US', name: 'États-Unis' },
];

export const DIGITS_ONLY = 'Le numéro ne doit contenir que des chiffres.';
const INVALID = 'Ce numéro n’est pas valide pour le pays choisi.';
const REQUIRED = 'Saisissez un numéro de téléphone.';

function initialState(defaultValue?: string): { country: CountryCode; national: string } {
  const parsed = defaultValue ? parsePhoneNumberFromString(defaultValue) : undefined;
  const country = parsed?.country && COUNTRIES.some((c) => c.code === parsed.country);
  return parsed && country
    ? { country: parsed.country as CountryCode, national: parsed.nationalNumber }
    : { country: 'BJ', national: '' };
}

export function toE164(country: CountryCode, national: string): string {
  const digits = national.replace(/\s/g, '');
  return digits ? `+${getCountryCallingCode(country)}${digits}` : '';
}

export interface PhoneInputProps {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  required?: boolean;
  defaultValue?: string;
  readOnly?: boolean;
  // Valeur E.164 à chaque saisie, pour un parent qui en a besoin avant l'envoi du formulaire.
  onValueChange?: (value: string) => void;
}

// Le champ affiché ne contient que le numéro national ; la valeur envoyée (champ caché `name`)
// est au format international E.164, que l'API revérifie de toute façon.
export function PhoneInput({
  label,
  name,
  hint,
  error,
  required,
  defaultValue,
  readOnly,
  onValueChange,
}: PhoneInputProps) {
  const id = useId();
  const [{ country, national }, setState] = useState(() => initialState(defaultValue));
  const setValue = (next: { country: CountryCode; national: string }) => {
    setState(next);
    onValueChange?.(toE164(next.country, next.national));
  };
  const [localError, setLocalError] = useState<string | undefined>();
  const shownError = localError ?? error;
  const describedBy = [hint && `${id}-hint`, shownError && `${id}-error`].filter(Boolean).join(' ');

  function onChange(raw: string) {
    if (/[^\d\s]/.test(raw)) {
      setLocalError(DIGITS_ONLY);
      return;
    }
    if (localError === DIGITS_ONLY) setLocalError(undefined);
    setValue({ country, national: raw });
  }

  function validate(nextCountry = country) {
    const full = toE164(nextCountry, national);
    if (!full) setLocalError(required ? REQUIRED : undefined);
    else setLocalError(isValidPhoneNumber(full) ? undefined : INVALID);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium text-primary">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {' '}
            *
          </span>
        )}
      </label>
      <div className="flex gap-2">
        <select
          aria-label={`Indicatif du pays pour ${label.toLowerCase()}`}
          value={country}
          disabled={readOnly}
          onChange={(event) => {
            const next = event.target.value as CountryCode;
            setValue({ country: next, national });
            if (national) validate(next);
          }}
          className="h-12 shrink-0 rounded-md border border-strong bg-surface px-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:bg-disabled"
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{getCountryCallingCode(c.code)})
            </option>
          ))}
        </select>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder={country === 'BJ' ? '01 97 00 00 00' : undefined}
          value={national}
          required={required}
          readOnly={readOnly}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => validate()}
          className={cx(
            'h-12 w-full min-w-0 rounded-md border bg-surface px-4 text-body text-primary placeholder:text-secondary',
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
            shownError ? 'border-danger' : 'border-strong',
          )}
        />
      </div>
      <input type="hidden" name={name} value={toE164(country, national)} />
      {hint && (
        <p id={`${id}-hint`} className="text-small text-secondary">
          {hint}
        </p>
      )}
      {shownError && (
        <p id={`${id}-error`} className="text-small text-danger">
          {shownError}
        </p>
      )}
    </div>
  );
}
