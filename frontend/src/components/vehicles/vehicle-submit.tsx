'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { photoViewLabels, REQUIRED_VIEWS, type Vehicle, type VehiclePhoto } from '@/lib/vehicles';
import { VehicleDocumentsForm } from './vehicle-documents-form';

const link = 'font-medium text-brand underline underline-offset-4';

export function VehicleSubmit({
  vehicle,
  photos,
  onSubmitted,
}: {
  vehicle: Vehicle;
  photos: VehiclePhoto[];
  onSubmitted: (vehicle: Vehicle) => void;
}) {
  const toast = useToast();
  const { agencies } = useCurrentUser();
  const [identityVerified, setIdentityVerified] = useState<boolean | null>(null);

  const agency = vehicle.agencyId ? agencies.find((item) => item.id === vehicle.agencyId) : null;
  useEffect(() => {
    if (vehicle.agencyId) return;
    void call(api.GET('/api/v1/verification/me')).then((result) =>
      setIdentityVerified(result.ok && result.data.identity.status === 'VERIFIED'),
    );
  }, [vehicle.agencyId]);

  const publisherReady = vehicle.agencyId ? agency?.status === 'VERIFIED' : identityVerified;
  const missingViews = REQUIRED_VIEWS.filter((view) => !photos.some((p) => p.view === view));

  return (
    <Card
      id="envoi"
      title="Envoyer pour vérification"
      description="Notre équipe vérifie les documents du véhicule avant de publier l’annonce. Ils restent privés."
    >
      <ul className="flex flex-col gap-1 text-small">
        <li>
          {publisherReady ? '✓ ' : '• '}
          {vehicle.agencyId ? (
            publisherReady ? (
              'Agence vérifiée'
            ) : (
              <>
                L’agence doit être vérifiée :{' '}
                <Link href={`/compte/agences/${vehicle.agencyId}#verification`} className={link}>
                  voir sa vérification
                </Link>
              </>
            )
          ) : publisherReady ? (
            'Pièce d’identité vérifiée'
          ) : (
            <>
              Votre pièce d’identité doit être vérifiée :{' '}
              <Link href="/compte/verification#identite" className={link}>
                la faire vérifier
              </Link>
            </>
          )}
        </li>
        <li>
          {missingViews.length === 0 ? '✓ Photos obligatoires ajoutées' : '• Photos à ajouter : '}
          {missingViews.map((view) => photoViewLabels[view]).join(', ')}
        </li>
      </ul>
      <VehicleDocumentsForm
        submitLabel="Envoyer pour vérification"
        disabled={!publisherReady || missingViews.length > 0}
        onSubmit={async (body) => {
          const result = await call(
            api.POST('/api/v1/vehicles/{id}/submit', {
              params: { path: { id: vehicle.id } },
              body,
            }),
          );
          if (!result.ok) {
            return toFormErrors(result.error, ['insuranceExpiresOn', 'inspectionExpiresOn']);
          }
          toast('Annonce envoyée pour vérification. Vous serez prévenu de la décision.');
          onSubmitted(result.data);
          return null;
        }}
      />
    </Card>
  );
}
