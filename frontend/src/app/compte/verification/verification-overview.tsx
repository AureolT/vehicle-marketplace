'use client';

import { useEffect, useState } from 'react';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import type { MyVerification } from '@/lib/verification';
import { PersonVerificationCard } from './person-verification-card';

export function VerificationOverview() {
  const [verification, setVerification] = useState<MyVerification | null>(null);
  const [failed, setFailed] = useState(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    void call(api.GET('/api/v1/verification/me')).then((result) => {
      if (result.ok) setVerification(result.data);
      else setFailed(true);
    });
  }, [reloads]);

  const reload = () => setReloads((count) => count + 1);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Vérification de mon identité</h1>
        <p className="text-body text-secondary">
          Sur Dohoun, chaque membre est vérifié : c’est ce qui permet aux propriétaires et aux
          locataires de se faire confiance. Vos pièces restent privées et ne sont vues que par
          l’équipe chargée des vérifications.
        </p>
      </div>
      {failed && (
        <FormAlert>Impossible de charger vos vérifications. Réessayez plus tard.</FormAlert>
      )}
      {!failed && !verification && <p className="text-body text-secondary">Chargement…</p>}
      {verification && (
        <>
          <PersonVerificationCard
            kind="IDENTITY"
            status={verification.identity}
            onSubmitted={reload}
          />
          <PersonVerificationCard
            kind="DRIVER_LICENSE"
            status={verification.driverLicense}
            onSubmitted={reload}
          />
        </>
      )}
    </div>
  );
}
