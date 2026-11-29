'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { VEHICLE_FIELD_NAMES, VehicleForm } from '@/components/vehicles/vehicle-form';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

export function NewVehicle() {
  const router = useRouter();
  const toast = useToast();
  const { user, agencies } = useCurrentUser();
  const agencyId = useSearchParams().get('agence');
  const agency = agencyId ? agencies.find((item) => item.id === agencyId) : undefined;

  if (agencyId && !agency) {
    return <FormAlert>Cette agence n’existe pas ou vous n’en faites pas partie.</FormAlert>;
  }
  if (!agency && !user.roles.includes('OWNER')) {
    return (
      <p className="text-body text-secondary">
        Devenez d’abord propriétaire depuis{' '}
        <Link
          href="/compte/profil#proprietaire"
          className="font-medium text-brand underline underline-offset-4"
        >
          votre profil
        </Link>{' '}
        pour proposer un véhicule.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Ajouter un véhicule</h1>
        <p className="text-body text-secondary">
          {agency ? `Pour l’agence ${agency.name}. ` : ''}L’annonce reste un brouillon : vous
          ajouterez ensuite les photos et les documents avant de l’envoyer pour vérification.
        </p>
      </div>
      <Card title="Informations">
        <VehicleForm
          submitLabel="Créer le brouillon"
          onSubmit={async (fields) => {
            const result = await call(
              api.POST('/api/v1/vehicles', {
                body: { ...fields, ...(agency ? { agencyId: agency.id } : {}) },
              }),
            );
            if (!result.ok) return toFormErrors(result.error, VEHICLE_FIELD_NAMES);
            toast('Brouillon créé. Ajoutez maintenant les photos.');
            router.push(`/compte/vehicules/${result.data.id}#photos`);
            return null;
          }}
        />
      </Card>
    </div>
  );
}
