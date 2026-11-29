'use client';

import { type ChangeEvent, useEffect, useId, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { uploadVehiclePhoto } from '@/lib/api/upload';
import { cx } from '@/lib/cx';
import {
  MAX_PHOTOS,
  type PhotoView,
  photoViewLabels,
  REQUIRED_VIEWS,
  type VehiclePhoto,
} from '@/lib/vehicles';

const smallButton =
  'rounded-sm px-1.5 py-0.5 text-caption font-medium text-brand underline underline-offset-4 disabled:text-disabled disabled:no-underline focus-visible:outline-2 focus-visible:outline-focus';

export function VehiclePhotos({
  vehicleId,
  editable,
  onChange,
}: {
  vehicleId: string;
  editable: boolean;
  onChange: (photos: VehiclePhoto[]) => void;
}) {
  const inputId = useId();
  const [photos, setPhotos] = useState<VehiclePhoto[] | null>(null);
  const [view, setView] = useState<PhotoView>('FRONT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const update = (next: VehiclePhoto[]) => {
    setPhotos(next);
    onChange(next);
  };

  useEffect(() => {
    void call(
      api.GET('/api/v1/vehicles/{id}/photos', { params: { path: { id: vehicleId } } }),
    ).then((result) => {
      if (result.ok) {
        setPhotos(result.data);
        onChange(result.data);
      } else setError('Impossible de charger les photos.');
    });
    // Chargées une fois par annonce ; les changements passent ensuite par update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleId]);

  const missing = REQUIRED_VIEWS.filter((required) => !photos?.some((p) => p.view === required));

  async function add(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !photos) return;
    setError(undefined);
    setBusy(true);
    const result = await uploadVehiclePhoto(vehicleId, file, view);
    setBusy(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['file']);
      return setError(errors.fields.file ?? errors.form);
    }
    update([...photos, result.data]);
    const nextMissing = REQUIRED_VIEWS.find(
      (required) => required !== view && !photos.some((p) => p.view === required),
    );
    if (nextMissing) setView(nextMissing);
  }

  async function move(index: number, offset: -1 | 1) {
    if (!photos) return;
    const ordered = [...photos];
    const [moved] = ordered.splice(index, 1);
    ordered.splice(index + offset, 0, moved as VehiclePhoto);
    setBusy(true);
    const result = await call(
      api.PUT('/api/v1/vehicles/{id}/photos/order', {
        params: { path: { id: vehicleId } },
        body: { photoIds: ordered.map((photo) => photo.id) },
      }),
    );
    setBusy(false);
    if (result.ok) update(result.data);
    else setError(toFormErrors(result.error).form);
  }

  async function remove(photo: VehiclePhoto) {
    if (!photos) return;
    setBusy(true);
    const result = await call(
      api.DELETE('/api/v1/vehicles/{id}/photos/{photoId}', {
        params: { path: { id: vehicleId, photoId: photo.id } },
      }),
    );
    setBusy(false);
    if (!result.ok) return setError(toFormErrors(result.error).form);
    update(
      photos
        .filter((item) => item.id !== photo.id)
        .map((item, position) => ({ ...item, position })),
    );
  }

  return (
    <Card
      id="photos"
      title="Photos"
      description={`Jusqu’à ${MAX_PHOTOS} photos. L’avant, l’arrière, un côté et l’intérieur sont obligatoires ; la première photo est la photo principale de l’annonce.`}
    >
      {error && <FormAlert>{error}</FormAlert>}
      {photos && missing.length > 0 && (
        <p className="text-small text-secondary">
          Vues encore attendues : {missing.map((item) => photoViewLabels[item]).join(', ')}.
        </p>
      )}
      {photos === null && !error && <p className="text-body text-secondary">Chargement…</p>}
      {photos && photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo.id} className="flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- lien temporaire ou photo déjà mise en cache par l'API */}
              <img
                src={photo.thumbnailUrl}
                alt={`${photoViewLabels[photo.view]}${index === 0 ? ' (photo principale)' : ''}`}
                className={cx(
                  'aspect-[4/3] w-full rounded-md border object-cover',
                  index === 0 ? 'border-brand' : 'border-default',
                )}
              />
              <span className="text-caption text-secondary">
                {photoViewLabels[photo.view]}
                {index === 0 && ' · principale'}
              </span>
              {editable && (
                <span className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={smallButton}
                    disabled={busy || index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    Avant
                  </button>
                  <button
                    type="button"
                    className={smallButton}
                    disabled={busy || index === photos.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    Après
                  </button>
                  <button
                    type="button"
                    className={smallButton}
                    disabled={busy}
                    onClick={() => void remove(photo)}
                    aria-label={`Retirer la photo ${photoViewLabels[photo.view]} n° ${index + 1}`}
                  >
                    Retirer
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && photos && photos.length < MAX_PHOTOS && (
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            label="Vue de la photo"
            options={Object.entries(photoViewLabels).map(([value, label]) => ({ value, label }))}
            value={view}
            onChange={(event) => setView(event.target.value as PhotoView)}
            className="w-48"
          />
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => void add(event)}
            disabled={busy}
            aria-label={`Ajouter une photo : ${photoViewLabels[view]}`}
            className="peer sr-only"
          />
          <label
            htmlFor={inputId}
            className={cx(
              buttonClasses({ variant: 'secondary', size: 'md' }),
              'cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
            )}
          >
            {busy ? 'Envoi en cours…' : 'Ajouter une photo'}
          </label>
        </div>
      )}
    </Card>
  );
}
