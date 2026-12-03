'use client';

import { type FormEvent, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { Icon } from '@/components/ui/icon';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage, toFormErrors } from '@/lib/api/errors';
import { uploadInspectionFile } from '@/lib/api/upload';
import {
  type Cleanliness,
  cleanlinessLabels,
  type Equipment,
  equipmentLabels,
  fileKindLabels,
  type FuelLevel,
  fuelLevelLabels,
  type InspectionFileKind,
  type InspectionSlug,
  type InspectionState,
  MAX_EXTRA_PHOTOS,
  REQUIRED_VIEWS,
  viewHints,
} from '@/lib/inspections';
import { CaptureButton, CaptureTile } from './capture-button';
import { PhotoTile, Remarks } from './inspection-summary';

const textareaClasses =
  'rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus';

const linkButton =
  'w-fit rounded-sm text-caption font-medium text-brand underline underline-offset-4 disabled:text-disabled disabled:no-underline focus-visible:outline-2 focus-visible:outline-focus';

export interface ReadingsDraft {
  odometerKm: string;
  fuelLevel: FuelLevel | '';
  cleanliness: Cleanliness | '';
  equipment: Equipment[];
  notes: string;
}

export const readingsOf = (state: InspectionState): ReadingsDraft => ({
  odometerKm: state.inspection?.odometerKm?.toString() ?? '',
  fuelLevel: state.inspection?.fuelLevel ?? '',
  cleanliness: state.inspection?.cleanliness ?? '',
  equipment: state.inspection?.equipment ?? [],
  notes: state.inspection?.notes ?? '',
});

export const readingsBody = (draft: ReadingsDraft) => ({
  odometerKm: draft.odometerKm.trim() === '' ? null : Number(draft.odometerKm),
  fuelLevel: draft.fuelLevel || null,
  cleanliness: draft.cleanliness || null,
  equipment: draft.equipment,
  notes: draft.notes.trim() || null,
});

// Saisie par le loueur ou le chauffeur : photos prises avec le téléphone, relevés, dégâts, envoi.
// Chaque action renvoie l'état des lieux complet ; `extra` ajoute les champs propres au retour.
export function InspectionEditor({
  bookingId,
  kind,
  state,
  onChange,
  extraFields,
  extraBody,
}: {
  bookingId: string;
  kind: InspectionSlug;
  state: InspectionState;
  onChange: (state: InspectionState) => void;
  extraFields?: React.ReactNode;
  // Champs en plus pour l'API ; null quand ils ne sont pas valides (l'enregistrement s'arrête).
  extraBody?: () => Record<string, unknown> | null;
}) {
  const toast = useToast();
  const notesId = useId();
  const path = { params: { path: { id: bookingId, kind } } };
  const inspection = state.inspection;
  const [readings, setReadings] = useState<ReadingsDraft>(() => readingsOf(state));
  const [odometerError, setOdometerError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [damage, setDamage] = useState({ area: '', description: '' });
  const [damageErrors, setDamageErrors] = useState<Record<string, string>>({});

  const photoOf = (view: InspectionFileKind) =>
    inspection?.photos.find((photo) => photo.kind === view) ?? null;
  const extras = inspection?.photos.filter((photo) => photo.kind === 'EXTRA') ?? [];
  const missing = inspection?.missing ?? [...REQUIRED_VIEWS];

  async function upload(file: File, fileKind: InspectionFileKind, slot: string, damageId?: string) {
    setBusy(slot);
    setSlotErrors((errors) => ({ ...errors, [slot]: '' }));
    const result = await uploadInspectionFile(bookingId, kind, file, fileKind, damageId);
    setBusy(null);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['file']);
      return setSlotErrors((all) => ({ ...all, [slot]: errors.fields.file ?? errors.form ?? '' }));
    }
    onChange(result.data);
  }

  async function removeFile(fileId: string) {
    setBusy(fileId);
    const result = await call(
      api.DELETE('/api/v1/bookings/{id}/inspections/{kind}/files/{fileId}', {
        params: { path: { id: bookingId, kind, fileId } },
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    onChange(result.data);
  }

  async function addDamage(event: FormEvent) {
    event.preventDefault();
    setBusy('damage');
    setDamageErrors({});
    const result = await call(
      api.POST('/api/v1/bookings/{id}/inspections/{kind}/damages', {
        ...path,
        body: { area: damage.area.trim(), description: damage.description.trim() },
      }),
    );
    setBusy(null);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['area', 'description']);
      setDamageErrors(errors.fields);
      if (errors.form) setError(errors.form);
      return;
    }
    setDamage({ area: '', description: '' });
    onChange(result.data);
  }

  async function removeDamage(damageId: string) {
    setBusy(damageId);
    const result = await call(
      api.DELETE('/api/v1/bookings/{id}/inspections/{kind}/damages/{damageId}', {
        params: { path: { id: bookingId, kind, damageId } },
      }),
    );
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    onChange(result.data);
  }

  async function saveReadings(): Promise<boolean> {
    setOdometerError(undefined);
    const extra = extraBody ? extraBody() : {};
    if (extra === null) return false;
    const body = { ...readingsBody(readings), ...extra };
    if (body.odometerKm !== null && (!Number.isInteger(body.odometerKm) || body.odometerKm < 0)) {
      setOdometerError('Kilométrage en nombre entier de kilomètres.');
      return false;
    }
    const result = await call(
      api.PUT('/api/v1/bookings/{id}/inspections/{kind}', { ...path, body: body as never }),
    );
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['odometerKm']);
      setOdometerError(errors.fields.odometerKm);
      setError(errors.form ?? null);
      return false;
    }
    onChange(result.data);
    return true;
  }

  async function save() {
    setBusy('save');
    setError(null);
    if (await saveReadings()) toast('Relevés enregistrés.');
    setBusy(null);
  }

  async function submit() {
    setBusy('submit');
    setError(null);
    if (!(await saveReadings())) return setBusy(null);
    const result = await call(api.POST('/api/v1/bookings/{id}/inspections/{kind}/submit', path));
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    toast('État des lieux envoyé au locataire.');
    onChange(result.data);
  }

  const toggleEquipment = (item: Equipment) =>
    setReadings((draft) => ({
      ...draft,
      equipment: draft.equipment.includes(item)
        ? draft.equipment.filter((value) => value !== item)
        : [...draft.equipment, item],
    }));

  return (
    <div className="flex flex-col gap-6">
      {inspection && inspection.remarks.length > 0 && <Remarks inspection={inspection} />}

      <Card
        title={`Photos (${REQUIRED_VIEWS.length - missing.length} / ${REQUIRED_VIEWS.length})`}
        description="Prenez les photos avec le locataire à côté de vous, depuis ce téléphone : chacune est horodatée à sa réception."
      >
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {REQUIRED_VIEWS.map((view) => {
            const photo = photoOf(view);
            const comparison = state.departure?.photos.find((item) => item.kind === view);
            return (
              <li key={view} className="flex flex-col gap-2">
                {photo ? (
                  <PhotoTile photo={photo} />
                ) : (
                  <CaptureTile
                    label={fileKindLabels[view]}
                    hint={viewHints[view]}
                    busy={busy === view}
                    disabled={busy !== null}
                    onFile={(file) => void upload(file, view, view)}
                  />
                )}
                <span className="flex items-center gap-1 text-caption font-medium">
                  {photo && <Icon name="check" className="size-3.5 text-success" />}
                  {fileKindLabels[view]}
                </span>
                {comparison && !photo && (
                  <PhotoTile photo={comparison} label={`Au départ : ${fileKindLabels[view]}`} />
                )}
                {photo && (
                  <CaptureButton
                    label={busy === view ? 'Envoi…' : 'Reprendre'}
                    ariaLabel={`Reprendre la photo : ${fileKindLabels[view]}`}
                    variant="ghost"
                    disabled={busy !== null}
                    onFile={(file) => void upload(file, view, view)}
                  />
                )}
                {slotErrors[view] && (
                  <p role="alert" className="text-caption text-danger">
                    {slotErrors[view]}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card
        title="Photos en plus"
        description={`Détails utiles (jantes, pare-brise, sièges…), ${MAX_EXTRA_PHOTOS} au maximum.`}
      >
        {extras.length > 0 && (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {extras.map((photo, index) => (
              <li key={photo.id} className="flex flex-col gap-1">
                <PhotoTile photo={photo} label={`Photo en plus ${index + 1}`} />
                <button
                  type="button"
                  className={linkButton}
                  disabled={busy !== null}
                  onClick={() => void removeFile(photo.id)}
                  aria-label={`Retirer la photo en plus ${index + 1}`}
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        {extras.length < MAX_EXTRA_PHOTOS && (
          <CaptureButton
            label={busy === 'EXTRA' ? 'Envoi…' : 'Ajouter une photo'}
            ariaLabel="Ajouter une photo en plus"
            disabled={busy !== null}
            onFile={(file) => void upload(file, 'EXTRA', 'EXTRA')}
          />
        )}
        {slotErrors.EXTRA && (
          <p role="alert" className="text-caption text-danger">
            {slotErrors.EXTRA}
          </p>
        )}
      </Card>

      <Card title="Relevés">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Kilométrage (km)"
            inputMode="numeric"
            required
            value={readings.odometerKm}
            error={odometerError}
            onChange={(event) =>
              setReadings((draft) => ({
                ...draft,
                odometerKm: event.target.value.replace(/[\s.]/g, ''),
              }))
            }
          />
          <SelectField
            label="Carburant"
            value={readings.fuelLevel}
            onChange={(event) =>
              setReadings((draft) => ({ ...draft, fuelLevel: event.target.value as FuelLevel }))
            }
            options={[
              { value: '', label: 'Choisir' },
              ...Object.entries(fuelLevelLabels).map(([value, label]) => ({ value, label })),
            ]}
          />
          <SelectField
            label="Propreté"
            value={readings.cleanliness}
            onChange={(event) =>
              setReadings((draft) => ({
                ...draft,
                cleanliness: event.target.value as Cleanliness,
              }))
            }
            options={[
              { value: '', label: 'Choisir' },
              ...Object.entries(cleanlinessLabels).map(([value, label]) => ({ value, label })),
            ]}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-small font-medium">Équipements présents</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(Object.keys(equipmentLabels) as Equipment[]).map((item) => (
              <label key={item} className="inline-flex items-center gap-2 text-small">
                <input
                  type="checkbox"
                  checked={readings.equipment.includes(item)}
                  onChange={() => toggleEquipment(item)}
                  className="accent-brand size-4"
                />
                {equipmentLabels[item]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={notesId} className="text-small font-medium">
            Remarque (facultatif)
          </label>
          <textarea
            id={notesId}
            rows={2}
            maxLength={500}
            value={readings.notes}
            onChange={(event) => setReadings((draft) => ({ ...draft, notes: event.target.value }))}
            className={textareaClasses}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          className="w-fit"
          onClick={() => void save()}
          loading={busy === 'save'}
          disabled={busy !== null}
        >
          Enregistrer les relevés
        </Button>
      </Card>

      <Card
        title={kind === 'departure' ? 'Dégâts déjà présents' : 'Nouveaux dégâts'}
        description={
          kind === 'departure'
            ? 'Notez chaque rayure, choc ou défaut visible, avec sa photo : ce qui n’est pas noté ne pourra pas être retenu au retour.'
            : 'Dégâts constatés au retour qui ne figurent pas à l’état des lieux de départ, avec leur photo.'
        }
      >
        {inspection && inspection.damages.length > 0 && (
          <ul className="flex flex-col gap-4">
            {inspection.damages.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-md border border-default p-3"
              >
                <p className="text-small">
                  <span className="font-medium">{item.area}</span> : {item.description}
                </p>
                {item.photos.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {item.photos.map((photo) => (
                      <PhotoTile key={photo.id} photo={photo} label={`Dégât : ${item.area}`} />
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {item.photos.length < 3 && (
                    <CaptureButton
                      label={busy === item.id ? 'Envoi…' : 'Photo du dégât'}
                      ariaLabel={`Photo du dégât : ${item.area}`}
                      disabled={busy !== null}
                      onFile={(file) => void upload(file, 'DAMAGE', item.id, item.id)}
                    />
                  )}
                  <button
                    type="button"
                    className={linkButton}
                    disabled={busy !== null}
                    onClick={() => void removeDamage(item.id)}
                    aria-label={`Retirer le dégât : ${item.area}`}
                  >
                    Retirer
                  </button>
                </div>
                {item.photos.length === 0 && (
                  <p className="text-caption text-danger">Photo obligatoire.</p>
                )}
                {slotErrors[item.id] && (
                  <p role="alert" className="text-caption text-danger">
                    {slotErrors[item.id]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addDamage} noValidate className="grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
          <TextField
            label="Zone"
            placeholder="Pare-chocs arrière"
            value={damage.area}
            error={damageErrors.area}
            onChange={(event) => setDamage((draft) => ({ ...draft, area: event.target.value }))}
          />
          <TextField
            label="Description"
            placeholder="Rayure de 10 cm, côté droit"
            value={damage.description}
            error={damageErrors.description}
            onChange={(event) =>
              setDamage((draft) => ({ ...draft, description: event.target.value }))
            }
          />
          <Button
            type="submit"
            variant="secondary"
            className="self-end"
            loading={busy === 'damage'}
            disabled={busy !== null}
          >
            Ajouter le dégât
          </Button>
        </form>
      </Card>

      {extraFields}

      {error && <FormAlert>{error}</FormAlert>}
      <div className="flex flex-col gap-2">
        <Button
          fullWidth
          onClick={() => void submit()}
          loading={busy === 'submit'}
          disabled={busy !== null || missing.length > 0}
        >
          Signer et envoyer au locataire
        </Button>
        <p className="text-center text-caption text-secondary">
          {missing.length > 0
            ? `Encore ${missing.length} photo${missing.length > 1 ? 's' : ''} à prendre. `
            : ''}
          {kind === 'departure'
            ? 'Le locataire signe ensuite depuis son téléphone, ou sur le vôtre avec un code SMS ; le versement part dès sa signature.'
            : 'Le locataire a ensuite 48 h pour accepter ou contester ; sans réponse, l’état des lieux est accepté.'}
        </p>
      </div>
    </div>
  );
}
