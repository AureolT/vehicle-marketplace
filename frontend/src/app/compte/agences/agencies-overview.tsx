'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { type Agency, api, call } from '@/lib/api/client';
import { agencyStatusLabels, formatAgencyRoles } from '@/lib/labels';
import { CreateAgencyForm } from './create-agency-form';
import { MyInvitations } from './my-invitations';

export function AgenciesOverview() {
  const [agencies, setAgencies] = useState<Agency[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/agencies/mine')).then((result) => {
      if (result.ok) setAgencies(result.data);
      else setFailed(true);
    });
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Agences</h1>
        <p className="text-body text-secondary">
          Une agence regroupe plusieurs véhicules et les personnes qui les gèrent.
        </p>
      </div>

      <MyInvitations
        onAccepted={(agency) => setAgencies((current) => [...(current ?? []), agency])}
      />

      <Card title="Mes agences">
        {failed && <FormAlert>Impossible de charger vos agences. Réessayez plus tard.</FormAlert>}
        {!failed && agencies === null && <p className="text-body text-secondary">Chargement…</p>}
        {agencies?.length === 0 && (
          <p className="text-body text-secondary">Vous ne faites partie d’aucune agence.</p>
        )}
        {agencies && agencies.length > 0 && (
          <ul className="flex flex-col">
            {agencies.map((agency) => (
              <li key={agency.id} className="border-t border-default first:border-t-0">
                <Link
                  href={`/compte/agences/${agency.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{agency.name}</span>
                    <span className="text-small text-secondary">
                      {agency.city} · {agencyStatusLabels[agency.status]}
                    </span>
                  </span>
                  <span className="text-small text-secondary">
                    {formatAgencyRoles(agency.myRoles)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {creating ? (
        <CreateAgencyForm onCancel={() => setCreating(false)} />
      ) : (
        <Button variant="secondary" className="w-fit" onClick={() => setCreating(true)}>
          Créer une agence
        </Button>
      )}
    </div>
  );
}
