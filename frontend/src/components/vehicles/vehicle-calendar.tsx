'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';
import { dayLabel, inRange, leadingBlanks, monthDays, monthLabel, todayIso } from '@/lib/calendar';
import { cx } from '@/lib/cx';
import type { Vehicle } from '@/lib/vehicles';

type Period = components['schemas']['VehicleUnavailability'];

const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MONTHS_AHEAD = 6;

export function VehicleCalendar({
  vehicle,
  onSaved,
}: {
  vehicle: Vehicle;
  onSaved: (vehicle: Vehicle) => void;
}) {
  const toast = useToast();
  const today = todayIso();
  const [year0, month0] = today.split('-').map(Number) as [number, number];
  const [offset, setOffset] = useState(0);
  const year = year0 + Math.floor((month0 - 1 + offset) / 12);
  const month = (month0 - 1 + offset) % 12;
  const days = monthDays(year, month);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [reloads, setReloads] = useState(0);
  const [range, setRange] = useState({ startsOn: '', endsOn: '', note: '' });
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const [first] = days;
    const last = days.at(-1);
    void call(
      api.GET('/api/v1/vehicles/{id}/unavailabilities', {
        params: { path: { id: vehicle.id }, query: { from: first, to: last } },
      }),
    ).then((result) => setPeriods(result.ok ? result.data : []));
    // Les jours du mois ne changent qu'avec le mois affiché.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, year, month, reloads]);

  const blockedBy = (iso: string) => periods.find((p) => inRange(iso, p.startsOn, p.endsOn));

  function pick(iso: string) {
    setErrors({ fields: {} });
    setRange((current) =>
      !current.startsOn || current.endsOn !== current.startsOn || iso < current.startsOn
        ? { ...current, startsOn: iso, endsOn: iso }
        : { ...current, endsOn: iso },
    );
  }

  async function block(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    if (!range.startsOn) fields.startsOn = 'Choisissez le premier jour.';
    if (!range.endsOn) fields.endsOn = 'Choisissez le dernier jour.';
    if (range.startsOn && range.endsOn && range.endsOn < range.startsOn) {
      fields.endsOn = 'Le dernier jour doit suivre le premier.';
    }
    if (Object.keys(fields).length > 0) return setErrors({ fields });
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/vehicles/{id}/unavailabilities', {
        params: { path: { id: vehicle.id } },
        body: {
          startsOn: range.startsOn,
          endsOn: range.endsOn,
          ...(range.note.trim() ? { note: range.note.trim() } : {}),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) return setErrors(toFormErrors(result.error, ['startsOn', 'endsOn', 'note']));
    setRange({ startsOn: '', endsOn: '', note: '' });
    setErrors({ fields: {} });
    setReloads((count) => count + 1);
    toast('Dates bloquées : le véhicule n’apparaît plus dans les recherches sur ces jours.');
  }

  async function unblock(period: Period) {
    const result = await call(
      api.DELETE('/api/v1/vehicles/{id}/unavailabilities/{periodId}', {
        params: { path: { id: vehicle.id, periodId: period.id } },
      }),
    );
    if (!result.ok) return setErrors(toFormErrors(result.error));
    setReloads((count) => count + 1);
    toast('Dates débloquées.', 'info');
  }

  return (
    <Card
      id="calendrier"
      title="Calendrier"
      description="Bloquez les jours où le véhicule n’est pas disponible : il disparaît des recherches sur ces dates. Les réservations acceptées s’y ajoutent automatiquement."
    >
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-label="Mois précédent"
          disabled={offset === 0}
          onClick={() => setOffset((value) => value - 1)}
        >
          ←
        </Button>
        <span className="text-body font-semibold">{monthLabel(year, month)}</span>
        <Button
          variant="secondary"
          size="sm"
          aria-label="Mois suivant"
          disabled={offset === MONTHS_AHEAD}
          onClick={() => setOffset((value) => value + 1)}
        >
          →
        </Button>
      </div>

      <div
        role="group"
        aria-label={monthLabel(year, month)}
        className="grid grid-cols-7 gap-1 text-center"
      >
        {WEEKDAYS.map((day) => (
          <span key={day} aria-hidden="true" className="py-1 text-caption text-secondary">
            {day}
          </span>
        ))}
        {Array.from({ length: leadingBlanks(year, month) }, (_, index) => (
          <span key={`vide-${index}`} />
        ))}
        {days.map((iso) => {
          const past = iso < today;
          const blocked = blockedBy(iso);
          const selected = range.startsOn && inRange(iso, range.startsOn, range.endsOn);
          const booked = Boolean(blocked?.bookingId);
          const state = past
            ? 'passé'
            : booked
              ? 'réservé'
              : blocked
                ? 'bloqué'
                : selected
                  ? 'sélectionné'
                  : 'libre';
          return (
            <button
              key={iso}
              type="button"
              disabled={past || Boolean(blocked)}
              aria-pressed={Boolean(selected)}
              aria-label={`${dayLabel(iso)} : ${state}`}
              onClick={() => pick(iso)}
              className={cx(
                'flex aspect-square items-center justify-center rounded-md border text-small focus-visible:outline-2 focus-visible:outline-focus sm:aspect-[4/3]',
                past && 'border-transparent text-disabled',
                booked && !past && 'border-accent bg-accent-subtle text-primary',
                blocked &&
                  !booked &&
                  !past &&
                  'border-default bg-subtle text-secondary line-through',
                selected && !blocked && 'border-brand bg-brand-subtle font-semibold text-brand',
                !past && !blocked && !selected && 'border-default bg-surface hover:bg-subtle',
              )}
            >
              {Number(iso.slice(8))}
            </button>
          );
        })}
      </div>

      {periods.length > 0 && (
        <ul className="flex flex-col gap-2 text-small" aria-label="Périodes bloquées">
          {periods.map((period) => (
            <li key={period.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {period.startsOn === period.endsOn
                  ? dayLabel(period.startsOn)
                  : `${dayLabel(period.startsOn)} → ${dayLabel(period.endsOn)}`}
                {period.bookingId ? (
                  <span className="text-secondary"> · réservation</span>
                ) : (
                  period.note && <span className="text-secondary"> · {period.note}</span>
                )}
              </span>
              {period.bookingId ? (
                <Link
                  href={`/compte/demandes/${period.bookingId}`}
                  className="rounded-sm text-small font-medium text-brand underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  Voir la réservation
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void unblock(period)}
                  className="rounded-sm text-small font-medium text-brand underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus"
                >
                  Débloquer
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={block}
        noValidate
        className="flex flex-col gap-4 border-t border-default pt-4"
      >
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Du"
            type="date"
            min={today}
            value={range.startsOn}
            onChange={(event) => setRange((r) => ({ ...r, startsOn: event.target.value }))}
            error={errors.fields.startsOn}
          />
          <TextField
            label="Au (inclus)"
            type="date"
            min={range.startsOn || today}
            value={range.endsOn}
            onChange={(event) => setRange((r) => ({ ...r, endsOn: event.target.value }))}
            error={errors.fields.endsOn}
          />
        </div>
        <TextField
          label="Note privée (facultatif)"
          maxLength={200}
          value={range.note}
          onChange={(event) => setRange((r) => ({ ...r, note: event.target.value }))}
          hint="Visible par vous et votre équipe uniquement, jamais par les locataires."
          error={errors.fields.note}
        />
        <Button type="submit" variant="secondary" loading={busy} className="w-fit">
          Bloquer ces dates
        </Button>
      </form>

      <RentalRules vehicle={vehicle} onSaved={onSaved} />
    </Card>
  );
}

function RentalRules({
  vehicle,
  onSaved,
}: {
  vehicle: Vehicle;
  onSaved: (vehicle: Vehicle) => void;
}) {
  const toast = useToast();
  const [rules, setRules] = useState({
    minRentalDays: String(vehicle.minRentalDays),
    maxRentalDays: String(vehicle.maxRentalDays),
    noticeDays: String(vehicle.noticeDays),
  });
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, string> = {};
    for (const [field, value] of Object.entries(rules)) {
      if (!/^\d+$/.test(value.trim())) fields[field] = 'Saisissez un nombre de jours.';
    }
    if (Object.keys(fields).length > 0) return setErrors({ fields });
    setBusy(true);
    const result = await call(
      api.PATCH('/api/v1/vehicles/{id}', {
        params: { path: { id: vehicle.id } },
        body: {
          minRentalDays: Number(rules.minRentalDays),
          maxRentalDays: Number(rules.maxRentalDays),
          noticeDays: Number(rules.noticeDays),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      return setErrors(
        toFormErrors(result.error, ['minRentalDays', 'maxRentalDays', 'noticeDays']),
      );
    }
    setErrors({ fields: {} });
    onSaved(result.data);
    toast('Règles de location enregistrées.');
  }

  const field = (name: keyof typeof rules) => ({
    inputMode: 'numeric' as const,
    value: rules[name],
    onChange: (event: { target: { value: string } }) =>
      setRules((current) => ({ ...current, [name]: event.target.value })),
    error: errors.fields[name],
  });

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4 border-t border-default pt-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-body font-semibold">Règles de location</h3>
        <p className="text-small text-secondary">
          Elles s’appliquent à chaque demande sur ce véhicule. Les locations se font à la journée.
        </p>
      </div>
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Durée minimale" hint="En jours, de 1 à 90" {...field('minRentalDays')} />
        <TextField label="Durée maximale" hint="En jours, 90 au plus" {...field('maxRentalDays')} />
        <TextField
          label="Préavis"
          hint="Jours entre la demande et le départ, de 0 à 30"
          {...field('noticeDays')}
        />
      </div>
      <Button type="submit" loading={busy} className="w-fit">
        Enregistrer les règles
      </Button>
    </form>
  );
}
