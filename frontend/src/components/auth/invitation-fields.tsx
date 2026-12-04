'use client';

import { PhoneInput } from '@/components/ui/phone-input';
import { TextField } from '@/components/ui/text-field';

export type InvitationMode = 'code' | 'phone';

// Bêta fermée (CU-BETA-01) : code d'invitation, ou numéro invité par une agence (gérant, chauffeur).
export function InvitationFields({
  mode,
  onModeChange,
  code,
  onCodeChange,
  onPhoneChange,
  contactEmail,
  error,
}: {
  mode: InvitationMode;
  onModeChange: (mode: InvitationMode) => void;
  code: string;
  onCodeChange: (code: string) => void;
  onPhoneChange: (phone: string) => void;
  contactEmail: string | null;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-default bg-subtle p-4">
      {mode === 'code' ? (
        <TextField
          label="Code d’invitation"
          name="invitationCode"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="DHN-XXXX-XXXX"
          hint="Pendant la bêta, l’inscription se fait sur invitation."
          value={code}
          onChange={(event) => onCodeChange(event.target.value)}
          required
          error={error}
        />
      ) : (
        <PhoneInput
          label="Numéro invité par l’agence"
          name="invitationPhone"
          hint="Le numéro auquel l’agence vous a invité. Vous le vérifierez ensuite par SMS pour rejoindre l’agence."
          onValueChange={onPhoneChange}
          required
          error={error}
        />
      )}
      <button
        type="button"
        onClick={() => onModeChange(mode === 'code' ? 'phone' : 'code')}
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        {mode === 'code'
          ? 'Invité par une agence ? Utiliser mon numéro'
          : 'J’ai un code d’invitation'}
      </button>
      {contactEmail && (
        <p className="text-small text-secondary">
          Pas de code ?{' '}
          <a
            href={`mailto:${contactEmail}`}
            className="font-medium text-brand underline underline-offset-4"
          >
            Écrivez-nous
          </a>{' '}
          ({contactEmail}).
        </p>
      )}
    </div>
  );
}
