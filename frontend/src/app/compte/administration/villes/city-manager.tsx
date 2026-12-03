'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { AdminCity } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { apiMessage, toFormErrors } from '@/lib/api/errors';
import { StatusBadge } from '../status-badge';

const COUNTRY = 'BJ';
const NAME_MIN = 2;
const NAME_MAX = 80;

function nameError(name: string): string | null {
  const length = name.trim().length;
  if (length < NAME_MIN) return `Nom de ${NAME_MIN} caractères au moins.`;
  if (length > NAME_MAX) return `Nom de ${NAME_MAX} caractères au plus.`;
  return null;
}

function AddCity({ onAdded }: { onAdded: (cities: AdminCity) => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = nameError(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/admin/cities', {
        body: { countryCode: COUNTRY, name: name.trim(), active: true },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['name']);
      return setError(errors.fields.name ?? errors.form ?? null);
    }
    toast(`${result.data.name} ajoutée.`);
    setName('');
    onAdded(result.data);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <TextField
        label="Nouvelle ville"
        value={name}
        maxLength={NAME_MAX}
        onChange={(event) => setName(event.target.value)}
        error={error ?? undefined}
        className="flex-1"
      />
      <Button type="submit" variant="secondary" loading={busy} className="sm:mt-7">
        Ajouter
      </Button>
    </form>
  );
}

function CityRow({
  city,
  index,
  count,
  busy,
  onMove,
  onChanged,
}: {
  city: AdminCity;
  index: number;
  count: number;
  busy: boolean;
  onMove: (from: number, to: number) => void;
  onChanged: (city: AdminCity) => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(city.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function update(body: { name?: string; active?: boolean }, done: string) {
    setSaving(true);
    setError(null);
    const result = await call(
      api.PATCH('/api/v1/admin/cities/{id}', { params: { path: { id: city.id } }, body }),
    );
    setSaving(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['name']);
      setError(errors.fields.name ?? errors.form ?? null);
      return false;
    }
    toast(done);
    onChanged(result.data);
    return true;
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = nameError(name);
    if (problem) return setError(problem);
    if (name.trim() === city.name) return setEditing(false);
    if (await update({ name: name.trim() }, 'Ville renommée.')) setEditing(false);
  }

  return (
    <li className="flex flex-col gap-2 border-t border-default py-3 first:border-t-0">
      {editing ? (
        <form
          onSubmit={rename}
          noValidate
          className="flex flex-col gap-2 sm:flex-row sm:items-start"
        >
          <TextField
            label={`Nom de ${city.name}`}
            value={name}
            maxLength={NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            error={error ?? undefined}
            className="flex-1"
          />
          <div className="flex gap-2 sm:mt-7">
            <Button type="submit" size="sm" loading={saving}>
              Enregistrer
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setName(city.name);
                setError(null);
                setEditing(false);
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-col">
            <span className="flex items-center gap-2 font-medium">
              {index + 1}. {city.name}
              {!city.active && <StatusBadge tone="neutral">Masquée</StatusBadge>}
            </span>
            <span className="text-caption text-secondary">
              {city.publishedVehicles} annonce{city.publishedVehicles > 1 ? 's' : ''} publiée
              {city.publishedVehicles > 1 ? 's' : ''}
            </span>
          </span>
          <span className="flex flex-wrap gap-1">
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || index === 0}
              onClick={() => onMove(index, index - 1)}
              aria-label={`Monter ${city.name}`}
            >
              ↑
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || index === count - 1}
              onClick={() => onMove(index, index + 1)}
              aria-label={`Descendre ${city.name}`}
            >
              ↓
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Renommer
            </Button>
            <Button
              size="sm"
              variant="secondary"
              loading={saving}
              onClick={() =>
                void update(
                  { active: !city.active },
                  city.active ? `${city.name} masquée.` : `${city.name} proposée.`,
                )
              }
            >
              {city.active ? 'Masquer' : 'Proposer'}
            </Button>
          </span>
        </div>
      )}
      {!editing && error && <FormAlert>{error}</FormAlert>}
    </li>
  );
}

// Villes proposées (CU-ADM-04) : ajouter, renommer, masquer et ordonner. Une ville masquée n'est plus
// proposée ; ses annonces restent.
export function CityManager() {
  const [cities, setCities] = useState<AdminCity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/admin/cities', { params: { query: { country: COUNTRY } } })).then(
      (result) => (result.ok ? setCities(result.data) : setFailed(true)),
    );
  }, []);

  async function move(from: number, to: number) {
    if (!cities) return;
    const next = [...cities];
    const [city] = next.splice(from, 1);
    next.splice(to, 0, city!);
    setMoving(true);
    setError(null);
    const result = await call(
      api.PUT('/api/v1/admin/cities/order', {
        body: { countryCode: COUNTRY, ids: next.map(({ id }) => id) },
      }),
    );
    setMoving(false);
    if (!result.ok) return setError(apiMessage(result.error));
    setCities(result.data);
  }

  if (failed) {
    return <FormAlert>Impossible de charger les villes. Réessayez plus tard.</FormAlert>;
  }
  if (!cities) return <p className="text-body text-secondary">Chargement…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Villes</h1>
        <p className="text-body text-secondary">
          Villes du Bénin proposées pour les annonces et la recherche, dans cet ordre. Une ville
          masquée n’est plus proposée ; ses annonces restent publiées.
        </p>
      </div>
      <Card title="Ajouter une ville">
        <AddCity onAdded={(city) => setCities([...cities, city])} />
      </Card>
      <Card title={`Villes (${cities.length})`}>
        {error && <FormAlert>{error}</FormAlert>}
        <ul className="flex flex-col" aria-label="Villes">
          {cities.map((city, index) => (
            <CityRow
              key={city.id}
              city={city}
              index={index}
              count={cities.length}
              busy={moving}
              onMove={(from, to) => void move(from, to)}
              onChanged={(next) =>
                setCities(cities.map((current) => (current.id === next.id ? next : current)))
              }
            />
          ))}
        </ul>
      </Card>
    </div>
  );
}
