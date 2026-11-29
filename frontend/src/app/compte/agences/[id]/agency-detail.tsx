'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { FormAlert } from '@/components/ui/form-alert';
import { type Agency, api, call } from '@/lib/api/client';
import { useCurrentUser } from '@/lib/current-user';
import { agencyStatusLabels, formatAgencyRoles } from '@/lib/labels';
import { AgencyInfo } from './agency-info';
import { AgencyInvitations } from './agency-invitations';
import { AgencyMembers } from './agency-members';
import { AgencyVehicles } from './agency-vehicles';
import { AgencyVerificationCard } from './agency-verification';
import { OwnershipTransfer } from './ownership-transfer';

export function AgencyDetail() {
  const { id } = useParams<{ id: string }>();
  const [agency, setAgency] = useState<Agency | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'not-found' | 'failed'>('loading');
  const [reloads, setReloads] = useState(0);
  const { setAgencies } = useCurrentUser();
  const reload = useCallback(() => setReloads((count) => count + 1), []);

  useEffect(() => {
    void call(api.GET('/api/v1/agencies/{id}', { params: { path: { id } } })).then((result) => {
      if (result.ok) {
        const loaded = result.data;
        setAgency(loaded);
        setAgencies((current) => current.map((item) => (item.id === loaded.id ? loaded : item)));
        setState('ready');
        return;
      }
      const status = (result.error as { statusCode?: number } | undefined)?.statusCode;
      setState(status === 404 || status === 400 ? 'not-found' : 'failed');
    });
  }, [id, reloads, setAgencies]);

  if (state === 'loading') return <p className="text-body text-secondary">Chargement…</p>;
  if (state === 'failed' || !agency) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert>
          {state === 'not-found'
            ? 'Cette agence n’existe pas ou vous n’en faites pas partie.'
            : 'Impossible de charger l’agence. Réessayez plus tard.'}
        </FormAlert>
        <BackLink />
      </div>
    );
  }

  const isOwner = agency.myRoles.includes('OWNER');
  const active = agency.status !== 'SUSPENDED';
  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">{agency.name}</h1>
        <p className="text-body text-secondary">
          {agencyStatusLabels[agency.status]} · Vous êtes{' '}
          {formatAgencyRoles(agency.myRoles).toLowerCase()}
        </p>
      </div>
      {!active && (
        <FormAlert>Cette agence est suspendue : elle ne peut plus être modifiée.</FormAlert>
      )}
      <AgencyInfo agency={agency} canEdit={active} onSaved={setAgency} />
      {active && <AgencyVerificationCard agency={agency} onVerified={reload} />}
      <AgencyVehicles agency={agency} canEdit={active} />
      <AgencyMembers agency={agency} />
      {isOwner && active && <AgencyInvitations agencyId={agency.id} />}
      {isOwner && active && <OwnershipTransfer agency={agency} onTransferred={reload} />}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/compte/agences"
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      ← Toutes mes agences
    </Link>
  );
}
