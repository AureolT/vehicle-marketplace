'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { adminAccountPath, type AdminVehicle, type AdminVehiclePage, auditPath } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { formatDateTime } from '@/lib/labels';
import { formatFcfa, vehicleStatusLabels } from '@/lib/vehicles';
import { Pager } from '../pager';
import { ReasonForm } from '../reason-form';
import { StatusBadge } from '../status-badge';

type Status = AdminVehicle['status'];

const STATUS_OPTIONS = [
  { value: '', label: 'Toutes (sauf brouillons)' },
  ...(['PUBLISHED', 'SUSPENDED', 'IN_REVIEW', 'ARCHIVED', 'DRAFT'] as Status[]).map((status) => ({
    value: status,
    label: vehicleStatusLabels[status],
  })),
];

const tones: Record<Status, 'success' | 'danger' | 'accent' | 'neutral'> = {
  PUBLISHED: 'success',
  SUSPENDED: 'danger',
  IN_REVIEW: 'accent',
  DRAFT: 'neutral',
  ARCHIVED: 'neutral',
};

function VehicleRow({
  vehicle,
  onChanged,
}: {
  vehicle: AdminVehicle;
  onChanged: (next: AdminVehicle) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const canSuspend = vehicle.status === 'PUBLISHED';
  const canReinstate = vehicle.status === 'SUSPENDED' && vehicle.suspendedByOperator;
  const { publisher } = vehicle;

  return (
    <li className="flex flex-col gap-2 border-t border-default pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/vehicules/${vehicle.id}`}
          className="font-medium text-brand underline underline-offset-4"
        >
          {vehicle.make} {vehicle.model} {vehicle.year}
        </Link>
        <StatusBadge tone={tones[vehicle.status]}>
          {vehicleStatusLabels[vehicle.status]}
        </StatusBadge>
      </div>
      <p className="text-small text-secondary">
        {vehicle.registrationNumber} · {vehicle.city} · {formatFcfa(vehicle.dailyPrice)} par jour ·{' '}
        {publisher.kind === 'AGENCY' ? (
          `agence ${publisher.name}`
        ) : (
          <Link href={adminAccountPath(publisher.id)} className="underline underline-offset-4">
            {publisher.name}
          </Link>
        )}{' '}
        · {vehicle.bookings} réservation{vehicle.bookings > 1 ? 's' : ''}
      </p>
      {vehicle.status === 'SUSPENDED' && vehicle.suspensionReason && (
        <p className="text-small">
          {vehicle.suspendedByOperator ? 'Suspendue par l’équipe' : 'Suspendue'}
          {vehicle.suspendedAt && ` le ${formatDateTime(vehicle.suspendedAt)}`} : «{' '}
          {vehicle.suspensionReason} »
        </p>
      )}
      {open ? (
        <ReasonForm
          label={canSuspend ? 'Motif, montré au loueur' : 'Motif du rétablissement'}
          submitLabel={canSuspend ? 'Suspendre l’annonce' : 'Rétablir l’annonce'}
          notice={
            canSuspend
              ? 'L’annonce sort de la recherche ; les réservations déjà acceptées ne changent pas.'
              : 'Si un document a expiré entre-temps, l’annonce reste suspendue pour ce motif.'
          }
          onSubmit={(reason) =>
            call(
              canSuspend
                ? api.POST('/api/v1/admin/vehicles/{id}/suspend', {
                    params: { path: { id: vehicle.id } },
                    body: { reason },
                  })
                : api.POST('/api/v1/admin/vehicles/{id}/reinstate', {
                    params: { path: { id: vehicle.id } },
                    body: { reason },
                  }),
            )
          }
          onDone={(next) => {
            setOpen(false);
            toast(
              canSuspend
                ? 'Annonce suspendue.'
                : next.status === 'PUBLISHED'
                  ? 'Annonce rétablie et republiée.'
                  : 'Suspension levée : l’annonce attend des documents à jour.',
            );
            onChanged(next);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          {(canSuspend || canReinstate) && (
            <Button
              size="sm"
              variant={canSuspend ? 'secondary' : 'primary'}
              onClick={() => setOpen(true)}
            >
              {canSuspend ? 'Suspendre' : 'Rétablir'}
            </Button>
          )}
          <Link
            href={auditPath({ targetId: vehicle.id })}
            className="self-center text-small text-secondary underline underline-offset-4"
          >
            Historique
          </Link>
        </div>
      )}
    </li>
  );
}

// Annonces (CU-ADM-04, variante A) : recherche, suspension avec un motif visible du loueur, puis
// rétablissement.
export function VehicleModeration() {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminVehiclePage | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void call(
      api.GET('/api/v1/admin/vehicles', {
        params: { query: { search: search || undefined, status: status || undefined, page } },
      }),
    ).then((result) => {
      if (!current) return;
      if (!result.ok) return setFailed(true);
      setData(result.data);
    });
    return () => {
      current = false;
    };
  }, [search, status, page]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (value.length === 1) return setError('Saisissez 2 caractères au moins.');
    setError(null);
    if (value === search) return;
    setData(null);
    setPage(1);
    setSearch(value);
  }

  const replace = (next: AdminVehicle) =>
    setData(
      (current) =>
        current && {
          ...current,
          data: current.data.map((vehicle) => (vehicle.id === next.id ? next : vehicle)),
        },
    );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Annonces</h1>
        <p className="text-body text-secondary">
          Recherchez par marque, modèle, plaque, propriétaire ou agence.
        </p>
      </div>
      <form
        onSubmit={submit}
        role="search"
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <TextField
          label="Rechercher une annonce"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          error={error ?? undefined}
          className="flex-1"
        />
        <SelectField
          label="Statut"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(event) => {
            setData(null);
            setPage(1);
            setStatus(event.target.value as Status | '');
          }}
          className="sm:w-56"
        />
        <Button type="submit" variant="secondary">
          Rechercher
        </Button>
      </form>
      {failed && <FormAlert>Impossible de charger les annonces. Réessayez plus tard.</FormAlert>}
      {!failed && !data && <p className="text-body text-secondary">Chargement…</p>}
      {data && (
        <Card title={`Annonces (${data.total})`}>
          {data.data.length === 0 ? (
            <p className="text-body text-secondary">Aucune annonce trouvée.</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Annonces">
              {data.data.map((vehicle) => (
                <VehicleRow key={vehicle.id} vehicle={vehicle} onChanged={replace} />
              ))}
            </ul>
          )}
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </Card>
      )}
    </div>
  );
}
