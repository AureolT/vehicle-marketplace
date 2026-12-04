import { PhoneInput } from '@/components/ui/phone-input';
import { TextField } from '@/components/ui/text-field';

export function CodeField({
  error,
  label = 'Code reçu par SMS',
}: {
  error?: string;
  label?: string;
}) {
  return (
    <TextField
      label={label}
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

export function PhoneField({
  error,
  hint,
  defaultValue,
  label = 'Numéro de téléphone',
  name = 'phone',
}: {
  error?: string;
  hint?: string;
  defaultValue?: string;
  label?: string;
  name?: string;
}) {
  return (
    <PhoneInput
      label={label}
      name={name}
      hint={hint}
      defaultValue={defaultValue}
      required
      error={error}
    />
  );
}

export interface Invitation {
  code?: string;
  phone?: string;
}

// Adresse de départ vers Google, avec la page de retour et, pendant la bêta fermée, l'invitation.
export function googleStartHref(returnTo?: string | null, invitation: Invitation = {}): string {
  const params = new URLSearchParams();
  if (returnTo) params.set('suite', returnTo);
  if (invitation.code?.trim()) params.set('invitation', invitation.code.trim());
  else if (invitation.phone) params.set('invitationPhone', invitation.phone);
  const query = params.toString();
  return query ? `/api/v1/auth/google?${query}` : '/api/v1/auth/google';
}

export function GoogleLink({
  returnTo,
  invitation,
}: {
  returnTo?: string | null;
  invitation?: Invitation;
}) {
  return (
    <>
      <div className="flex items-center gap-3 text-small text-secondary">
        <span className="h-px flex-1 bg-subtle" />
        ou
        <span className="h-px flex-1 bg-subtle" />
      </div>
      <a
        href={googleStartHref(returnTo, invitation)}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-strong bg-surface px-5 font-medium text-primary hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Continuer avec Google
      </a>
    </>
  );
}
