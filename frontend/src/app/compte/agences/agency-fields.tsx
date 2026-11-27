import { EmailField } from '@/components/ui/email-field';
import { PhoneInput } from '@/components/ui/phone-input';
import { TextField } from '@/components/ui/text-field';
import type { Agency } from '@/lib/api/client';

export function AgencyFields({
  agency,
  errors,
  readOnly = false,
}: {
  agency?: Agency;
  errors: Record<string, string>;
  readOnly?: boolean;
}) {
  return (
    <>
      <TextField
        label="Nom de l’agence"
        name="name"
        autoComplete="organization"
        defaultValue={agency?.name}
        required
        readOnly={readOnly}
        error={errors.name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Ville"
          name="city"
          autoComplete="address-level2"
          placeholder="Cotonou"
          defaultValue={agency?.city}
          required
          readOnly={readOnly}
          error={errors.city}
        />
        <PhoneInput
          label="Téléphone de l’agence"
          name="agencyPhone"
          hint={readOnly ? undefined : 'Fixe ou mobile.'}
          defaultValue={agency?.phone}
          required
          readOnly={readOnly}
          error={errors.agencyPhone}
        />
      </div>
      <EmailField
        label="E-mail de l’agence (facultatif)"
        name="email"
        defaultValue={agency?.email ?? ''}
        readOnly={readOnly}
        error={errors.email}
      />
    </>
  );
}
