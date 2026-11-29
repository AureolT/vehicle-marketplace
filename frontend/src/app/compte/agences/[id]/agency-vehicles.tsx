'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { VehicleList } from '@/components/vehicles/vehicle-list';
import { type Agency, api, call } from '@/lib/api/client';
import type { Vehicle } from '@/lib/vehicles';

export function AgencyVehicles({ agency, canEdit }: { agency: Agency; canEdit: boolean }) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/vehicles', { params: { path: { id: agency.id } } }),
    ).then((result) => setVehicles(result.ok ? result.data : []));
  }, [agency.id]);

  return (
    <Card
      id="vehicules"
      title="Véhicules"
      description={
        agency.status === 'VERIFIED'
          ? 'Les annonces sont publiées dès que les documents de chaque véhicule sont validés.'
          : 'Vous pouvez préparer les annonces dès maintenant ; elles pourront être envoyées pour vérification une fois l’agence vérifiée.'
      }
    >
      {vehicles === null ? (
        <p className="text-body text-secondary">Chargement…</p>
      ) : (
        <VehicleList vehicles={vehicles} empty="Aucun véhicule pour le moment." />
      )}
      {canEdit && (
        <Link
          href={`/compte/vehicules/nouveau?agence=${agency.id}`}
          className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'w-fit' })}
        >
          Ajouter un véhicule
        </Link>
      )}
    </Card>
  );
}
