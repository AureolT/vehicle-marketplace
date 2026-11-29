'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { VehicleList } from '@/components/vehicles/vehicle-list';
import { api, call } from '@/lib/api/client';
import { useCurrentUser } from '@/lib/current-user';
import type { Vehicle } from '@/lib/vehicles';

export function VehiclesOverview() {
  const { user } = useCurrentUser();
  const isOwner = user.roles.includes('OWNER');
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isOwner) return;
    void call(api.GET('/api/v1/vehicles/mine')).then((result) => {
      if (result.ok) setVehicles(result.data);
      else setFailed(true);
    });
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h1">Mes véhicules</h1>
        <p className="text-body text-secondary">
          Pour proposer un véhicule, devenez d’abord propriétaire depuis{' '}
          <Link
            href="/compte/profil#proprietaire"
            className="font-medium text-brand underline underline-offset-4"
          >
            votre profil
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-h1">Mes véhicules</h1>
          <p className="text-body text-secondary">
            Préparez vos annonces, puis envoyez-les pour vérification : elles sont publiées dès que
            leurs documents sont validés.
          </p>
        </div>
        <Link href="/compte/vehicules/nouveau" className={buttonClasses({ variant: 'accent' })}>
          Ajouter un véhicule
        </Link>
      </div>
      {failed && <FormAlert>Impossible de charger vos véhicules. Réessayez plus tard.</FormAlert>}
      {!failed && !vehicles && <p className="text-body text-secondary">Chargement…</p>}
      {vehicles && (
        <Card title="Annonces">
          <VehicleList vehicles={vehicles} empty="Vous n’avez encore proposé aucun véhicule." />
        </Card>
      )}
    </div>
  );
}
