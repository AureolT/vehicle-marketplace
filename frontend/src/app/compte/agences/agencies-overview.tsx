'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { useCurrentUser } from '@/lib/current-user';
import { agencyStatusLabels, formatAgencyRoles } from '@/lib/labels';
import { MyInvitations } from './my-invitations';

export function AgenciesOverview() {
  const { agencies, setAgencies } = useCurrentUser();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Mes agences</h1>
        <p className="text-body text-secondary">Choisissez l’agence dans laquelle travailler.</p>
      </div>

      <MyInvitations onAccepted={(agency) => setAgencies((current) => [...current, agency])} />

      <Card title="Agences">
        {agencies.length === 0 ? (
          <p className="text-body text-secondary">Vous ne faites partie d’aucune agence.</p>
        ) : (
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

      <Link
        href="/compte/agences/nouvelle"
        className="w-fit text-small font-medium text-brand underline underline-offset-4"
      >
        Créer une agence
      </Link>
    </div>
  );
}
