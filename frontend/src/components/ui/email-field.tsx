'use client';

import { useState } from 'react';
import { TextField, type TextFieldProps } from './text-field';

export const INVALID_EMAIL = 'Saisissez une adresse email valide (ex. nom@domaine.bj).';
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function EmailField({ error, onBlur, ...props }: Omit<TextFieldProps, 'type'>) {
  const [localError, setLocalError] = useState<string | undefined>();
  return (
    <TextField
      {...props}
      type="email"
      autoComplete={props.autoComplete ?? 'email'}
      autoCapitalize="none"
      error={localError ?? error}
      onChange={(event) => {
        if (localError && EMAIL.test(event.target.value.trim())) setLocalError(undefined);
        props.onChange?.(event);
      }}
      onBlur={(event) => {
        const value = event.target.value.trim();
        setLocalError(value && !EMAIL.test(value) ? INVALID_EMAIL : undefined);
        onBlur?.(event);
      }}
    />
  );
}
