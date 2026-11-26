'use client';

import { useState } from 'react';
import { TextField, type TextFieldProps } from './text-field';

export function PasswordField(props: Omit<TextFieldProps, 'type' | 'trailing'>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
          className="rounded-sm px-2 py-1 text-small font-medium text-brand focus-visible:outline-2 focus-visible:outline-focus"
        >
          {visible ? 'Masquer' : 'Afficher'}
        </button>
      }
    />
  );
}
