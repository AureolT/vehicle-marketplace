'use client';

import { type FormEvent, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import type { FormErrors } from '@/lib/api/errors';
import {
  categoryLabels,
  type CreateVehicle,
  driverOptionLabels,
  formatFcfa,
  fuelLabels,
  previewTotal,
  transmissionLabels,
  type Vehicle,
} from '@/lib/vehicles';

export type VehicleFields = Omit<CreateVehicle, 'agencyId'>;

export const VEHICLE_FIELD_NAMES = [
  'category',
  'make',
  'model',
  'year',
  'transmission',
  'fuel',
  'seats',
  'airConditioning',
  'color',
  'description',
  'registrationNumber',
  'cityId',
  'district',
  'dailyPrice',
  'weeklyDiscountPercent',
  'monthlyDiscountPercent',
  'depositAmount',
  'dailyMileageLimitKm',
  'driverOption',
  'driverDailyPrice',
] as const;

type Draft = Record<(typeof VEHICLE_FIELD_NAMES)[number], string>;

const NUMERIC_FIELDS = [
  'year',
  'seats',
  'dailyPrice',
  'weeklyDiscountPercent',
  'monthlyDiscountPercent',
  'depositAmount',
  'dailyMileageLimitKm',
  'driverDailyPrice',
] as const;

const REQUIRED_FIELDS: Partial<Record<keyof Draft, string>> = {
  make: 'la marque',
  model: 'le modèle',
  year: 'l’année',
  seats: 'le nombre de places',
  color: 'la couleur',
  registrationNumber: 'l’immatriculation',
  cityId: 'la ville',
  district: 'le quartier',
  dailyPrice: 'le prix par jour',
  depositAmount: 'la caution (0 si aucune)',
};

const toText = (value: number | string | boolean | null | undefined) =>
  value === null || value === undefined ? '' : String(value);

function initialDraft(vehicle?: Vehicle): Draft {
  return {
    category: vehicle?.category ?? 'SEDAN',
    make: vehicle?.make ?? '',
    model: vehicle?.model ?? '',
    year: toText(vehicle?.year),
    transmission: vehicle?.transmission ?? 'MANUAL',
    fuel: vehicle?.fuel ?? 'PETROL',
    seats: toText(vehicle?.seats ?? 5),
    airConditioning: vehicle ? String(vehicle.airConditioning) : 'true',
    color: vehicle?.color ?? '',
    description: vehicle?.description ?? '',
    registrationNumber: vehicle?.registrationNumber ?? '',
    cityId: vehicle?.cityId ?? '',
    district: vehicle?.district ?? '',
    dailyPrice: toText(vehicle?.dailyPrice),
    weeklyDiscountPercent: toText(vehicle?.weeklyDiscountPercent),
    monthlyDiscountPercent: toText(vehicle?.monthlyDiscountPercent),
    depositAmount: toText(vehicle?.depositAmount ?? 0),
    dailyMileageLimitKm: toText(vehicle?.dailyMileageLimitKm),
    driverOption: vehicle?.driverOption ?? 'WITHOUT_DRIVER',
    driverDailyPrice: toText(vehicle?.driverDailyPrice),
  };
}

const digits = (value: string) => value.replace(/\s/g, '');
const toNumber = (value: string) => (digits(value) === '' ? Number.NaN : Number(digits(value)));
const toOptionalNumber = (value: string) => (digits(value) === '' ? null : Number(digits(value)));

export function toVehicleFields(draft: Draft): VehicleFields {
  const withDriver = draft.driverOption !== 'WITHOUT_DRIVER';
  return {
    category: draft.category as VehicleFields['category'],
    make: draft.make,
    model: draft.model,
    year: toNumber(draft.year),
    transmission: draft.transmission as VehicleFields['transmission'],
    fuel: draft.fuel as VehicleFields['fuel'],
    seats: toNumber(draft.seats),
    airConditioning: draft.airConditioning === 'true',
    color: draft.color,
    description: draft.description.trim() || null,
    registrationNumber: draft.registrationNumber,
    cityId: draft.cityId,
    district: draft.district,
    dailyPrice: toNumber(draft.dailyPrice),
    weeklyDiscountPercent: toOptionalNumber(draft.weeklyDiscountPercent),
    monthlyDiscountPercent: toOptionalNumber(draft.monthlyDiscountPercent),
    depositAmount: toNumber(draft.depositAmount),
    dailyMileageLimitKm: toOptionalNumber(draft.dailyMileageLimitKm),
    driverOption: draft.driverOption as VehicleFields['driverOption'],
    driverDailyPrice: withDriver ? toOptionalNumber(draft.driverDailyPrice) : null,
  };
}

// Montants et nombres : chiffres et espaces seulement, comme pour les numéros de téléphone.
function localErrors(draft: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [field, label] of Object.entries(REQUIRED_FIELDS)) {
    if (!draft[field as keyof Draft].trim()) errors[field] = `Indiquez ${label}.`;
  }
  for (const field of NUMERIC_FIELDS) {
    if (draft[field] && !/^[\d\s]+$/.test(draft[field])) {
      errors[field] = 'Saisissez uniquement des chiffres.';
    }
  }
  if (draft.driverOption !== 'WITHOUT_DRIVER' && !draft.driverDailyPrice.trim()) {
    errors.driverDailyPrice = 'Indiquez le supplément chauffeur par jour.';
  }
  return errors;
}

const optionsOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export function VehicleForm({
  vehicle,
  submitLabel,
  onSubmit,
}: {
  vehicle?: Vehicle;
  submitLabel: string;
  onSubmit: (fields: VehicleFields) => Promise<FormErrors | null>;
}) {
  const descriptionId = useId();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(vehicle));
  const [cities, setCities] = useState<{ value: string; label: string }[]>([]);

  useEffect(() => {
    void call(api.GET('/api/v1/cities')).then((result) => {
      if (!result.ok) return;
      const options = result.data.map((city) => ({ value: city.id, label: city.name }));
      setCities(options);
      setDraft((current) =>
        current.cityId || !options[0] ? current : { ...current, cityId: options[0].value },
      );
    });
  }, []);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  const set = (field: keyof Draft, value: string) =>
    setDraft((current) => ({ ...current, [field]: value }));
  const input = (field: keyof Draft) => ({
    name: field,
    value: draft[field],
    onChange: (event: { target: { value: string } }) => set(field, event.target.value),
    error: errors.fields[field],
  });
  const amount = (field: keyof Draft) => ({ ...input(field), inputMode: 'numeric' as const });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fields = localErrors(draft);
    if (Object.keys(fields).length > 0) {
      setErrors({ form: 'Vérifiez les champs signalés.', fields });
      return;
    }
    setBusy(true);
    const result = await onSubmit(toVehicleFields(draft));
    setBusy(false);
    setErrors(result ?? { fields: {} });
  }

  const prices = toVehicleFields(draft);
  const withDriver = draft.driverOption !== 'WITHOUT_DRIVER';
  const driverOnly = draft.driverOption === 'WITH_DRIVER';
  const canPreview = Number.isInteger(prices.dailyPrice) && prices.dailyPrice > 0;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      {errors.form && <FormAlert>{errors.form}</FormAlert>}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-h3">Le véhicule</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Catégorie"
            options={optionsOf(categoryLabels)}
            {...input('category')}
          />
          <TextField label="Marque" required autoComplete="off" {...input('make')} />
          <TextField label="Modèle" required autoComplete="off" {...input('model')} />
          <TextField label="Année" required {...amount('year')} />
          <SelectField
            label="Boîte de vitesses"
            options={optionsOf(transmissionLabels)}
            {...input('transmission')}
          />
          <SelectField label="Carburant" options={optionsOf(fuelLabels)} {...input('fuel')} />
          <TextField label="Nombre de places" required {...amount('seats')} />
          <TextField label="Couleur" required {...input('color')} />
          <SelectField
            label="Climatisation"
            options={[
              { value: 'true', label: 'Oui' },
              { value: 'false', label: 'Non' },
            ]}
            {...input('airConditioning')}
          />
          <TextField
            label="Immatriculation"
            required
            autoComplete="off"
            hint="Jamais affichée sur l’annonce : seul le locataire d’une réservation confirmée la verra."
            {...input('registrationNumber')}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={descriptionId} className="text-small font-medium text-primary">
            Description (facultatif)
          </label>
          <textarea
            id={descriptionId}
            name="description"
            rows={4}
            maxLength={2000}
            value={draft.description}
            onChange={(event) => set('description', event.target.value)}
            className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
          />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-h3">Le lieu</legend>
        <p className="text-small text-secondary">
          Seuls la ville et le quartier apparaissent sur l’annonce ; l’adresse exacte est donnée au
          locataire après sa réservation.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Ville"
            options={cities.length > 0 ? cities : [{ value: '', label: 'Chargement…' }]}
            disabled={cities.length === 0}
            {...input('cityId')}
          />
          <TextField label="Quartier" required {...input('district')} />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-h3">Les tarifs</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Prix par jour (FCFA)" required {...amount('dailyPrice')} />
          <TextField
            label="Caution (FCFA)"
            required
            hint="Jamais incluse dans le prix. 0 si vous n’en demandez pas."
            {...amount('depositAmount')}
          />
          <TextField
            label="Réduction à la semaine (%)"
            hint="À partir de 7 jours. Facultatif."
            {...amount('weeklyDiscountPercent')}
          />
          <TextField
            label="Réduction au mois (%)"
            hint="À partir de 28 jours. Facultatif."
            {...amount('monthlyDiscountPercent')}
          />
          <TextField
            label="Kilomètres par jour"
            hint="Laissez vide pour un kilométrage illimité."
            {...amount('dailyMileageLimitKm')}
          />
          <SelectField
            label="Chauffeur"
            options={optionsOf(driverOptionLabels)}
            {...input('driverOption')}
          />
          {withDriver && (
            <TextField
              label="Supplément chauffeur par jour (FCFA)"
              required
              {...amount('driverDailyPrice')}
            />
          )}
        </div>
        <p className="text-small text-secondary">Le carburant reste à la charge du locataire.</p>
        {canPreview && (
          <div
            role="group"
            aria-label="Aperçu du prix pour le locataire"
            className="grid gap-2 rounded-md bg-subtle p-4 text-small sm:grid-cols-3"
          >
            {[1, 7, 28].map((days) => (
              <div key={days} className="flex flex-col">
                <span className="text-secondary">
                  {days} jour{days > 1 ? 's' : ''}
                  {driverOnly ? ', avec chauffeur' : ''}
                </span>
                <span className="font-medium">
                  {formatFcfa(previewTotal(prices, days, driverOnly))}
                </span>
              </div>
            ))}
          </div>
        )}
      </fieldset>

      <Button type="submit" loading={busy} className="w-fit">
        {submitLabel}
      </Button>
    </form>
  );
}
