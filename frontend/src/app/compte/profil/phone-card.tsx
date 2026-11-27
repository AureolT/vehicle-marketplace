'use client';

import { useState } from 'react';
import { PhoneSetup } from '@/components/account/phone-setup';
import { Card } from '@/components/ui/card';
import { VerifiedBadge } from '@/components/ui/verified-badge';
import { useCurrentUser } from '@/lib/current-user';

export function PhoneCard() {
  const { user } = useCurrentUser();
  const [changing, setChanging] = useState(false);

  return (
    <Card
      id="telephone"
      title="Téléphone"
      description="Un numéro vérifié est demandé pour créer une agence, proposer un véhicule, rejoindre une agence et réserver."
    >
      {user.phoneVerified && !changing ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-body">{user.phone}</span>
          <VerifiedBadge verified />
          <button
            type="button"
            className="text-small font-medium text-brand underline underline-offset-4"
            onClick={() => setChanging(true)}
          >
            Changer de numéro
          </button>
        </div>
      ) : (
        <PhoneSetup changing={changing} onDone={() => setChanging(false)} />
      )}
    </Card>
  );
}
