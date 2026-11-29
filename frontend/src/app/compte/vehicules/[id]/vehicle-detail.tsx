'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { VEHICLE_FIELD_NAMES, VehicleForm } from '@/components/vehicles/vehicle-form';
import { VehicleCalendar } from '@/components/vehicles/vehicle-calendar';
import { VehicleDocuments } from '@/components/vehicles/vehicle-documents';
import { VehicleStatusBadge } from '@/components/vehicles/vehicle-list';
import { VehiclePhotos } from '@/components/vehicles/vehicle-photos';
import { VehicleSubmit } from '@/components/vehicles/vehicle-submit';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import type { Vehicle, VehiclePhoto } from '@/lib/vehicles';

const STATUS_HELP: Record<
  Vehicle['status'],
  { tone: 'info' | 'success' | 'danger'; text: string }
> = {
  DRAFT: {
    tone: 'info',
    text: 'Brouillon : ajoutez les photos et les documents du véhicule, puis envoyez l’annonce pour vérification.',
  },
  IN_REVIEW: {
    tone: 'info',
    text: 'En vérification : notre équipe examine les documents. Vous serez prévenu dès la décision.',
  },
  PUBLISHED: {
    tone: 'success',
    text: 'Publiée : l’annonce est visible par les locataires. Prix, description et photos restent modifiables ; une nouvelle immatriculation la renverrait en brouillon.',
  },
  SUSPENDED: {
    tone: 'danger',
    text: 'Suspendue : l’annonce n’est plus visible. Envoyez les documents à jour ci-dessous : l’annonce sera republiée dès leur validation.',
  },
  ARCHIVED: {
    tone: 'info',
    text: 'Archivée : l’annonce n’est plus proposée et ne peut plus être modifiée.',
  },
};

export function VehicleDetail() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { agencies } = useCurrentUser();
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [photos, setPhotos] = useState<VehiclePhoto[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'not-found' | 'failed'>('loading');
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | undefined>();

  useEffect(() => {
    void call(api.GET('/api/v1/vehicles/{id}', { params: { path: { id } } })).then((result) => {
      if (result.ok) {
        setVehicle(result.data);
        return setState('ready');
      }
      const status = (result.error as { statusCode?: number } | undefined)?.statusCode;
      setState(status === 404 || status === 400 ? 'not-found' : 'failed');
    });
  }, [id]);

  if (state === 'loading') return <p className="text-body text-secondary">Chargement…</p>;
  if (!vehicle) {
    return (
      <FormAlert>
        {state === 'not-found'
          ? 'Cette annonce n’existe pas ou vous ne la gérez pas.'
          : 'Impossible de charger l’annonce. Réessayez plus tard.'}
      </FormAlert>
    );
  }

  const agency = vehicle.agencyId ? agencies.find((item) => item.id === vehicle.agencyId) : null;
  const backHref = agency ? `/compte/agences/${agency.id}#vehicules` : '/compte/vehicules';
  const editable = vehicle.status !== 'ARCHIVED';
  const help = STATUS_HELP[vehicle.status];

  async function archive() {
    if (
      !window.confirm('Archiver définitivement cette annonce ? Elle ne pourra plus être republiée.')
    ) {
      return;
    }
    setArchiving(true);
    const result = await call(
      api.POST('/api/v1/vehicles/{id}/archive', { params: { path: { id: vehicle!.id } } }),
    );
    setArchiving(false);
    if (!result.ok) return setArchiveError(toFormErrors(result.error).form);
    setVehicle(result.data);
    toast('Annonce archivée.', 'info');
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={backHref}
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        {agency ? `Véhicules de ${agency.name}` : 'Mes véhicules'}
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">
          {vehicle.make} {vehicle.model} ({vehicle.year})
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-small text-secondary">
          <VehicleStatusBadge status={vehicle.status} />
          <span>
            {vehicle.city.name}, {vehicle.district}
          </span>
        </div>
      </div>
      <FormAlert tone={help.tone}>
        {help.text}
        {vehicle.status === 'SUSPENDED' &&
          vehicle.suspensionReason &&
          ` (${vehicle.suspensionReason})`}
      </FormAlert>

      <VehiclePhotos vehicleId={vehicle.id} editable={editable} onChange={setPhotos} />

      {(vehicle.status === 'PUBLISHED' || vehicle.status === 'SUSPENDED') && (
        <VehicleDocuments vehicle={vehicle} />
      )}

      {vehicle.status === 'DRAFT' && (
        <VehicleSubmit vehicle={vehicle} photos={photos} onSubmitted={setVehicle} />
      )}

      {editable && <VehicleCalendar key={vehicle.id} vehicle={vehicle} onSaved={setVehicle} />}

      {editable && (
        <Card title="Informations de l’annonce">
          <VehicleForm
            key={vehicle.updatedAt}
            vehicle={vehicle}
            submitLabel="Enregistrer les modifications"
            onSubmit={async (fields) => {
              const result = await call(
                api.PATCH('/api/v1/vehicles/{id}', {
                  params: { path: { id: vehicle.id } },
                  body: fields,
                }),
              );
              if (!result.ok) return toFormErrors(result.error, VEHICLE_FIELD_NAMES);
              const backToDraft = vehicle.status !== 'DRAFT' && result.data.status === 'DRAFT';
              setVehicle(result.data);
              toast(
                backToDraft
                  ? 'Immatriculation modifiée : l’annonce est revenue en brouillon. Renvoyez-la avec ses documents à jour.'
                  : 'Annonce enregistrée.',
                backToDraft ? 'info' : 'success',
              );
              return null;
            }}
          />
        </Card>
      )}

      {editable && (
        <Card
          title="Archiver l’annonce"
          description="L’annonce disparaît définitivement ; la plaque pourra être proposée dans une nouvelle annonce."
        >
          {archiveError && <FormAlert>{archiveError}</FormAlert>}
          <Button
            variant="secondary"
            loading={archiving}
            onClick={() => void archive()}
            className="w-fit"
          >
            Archiver
          </Button>
        </Card>
      )}
    </div>
  );
}
