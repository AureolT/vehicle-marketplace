'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { MissionCard } from '@/components/bookings/mission-card';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import type { Mission } from '@/lib/bookings';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';

const PERIODS = [
  { key: 'upcoming', label: 'À venir', href: '/compte/missions', empty: 'Aucune mission prévue.' },
  {
    key: 'past',
    label: 'Passées',
    href: '/compte/missions?periode=passees',
    empty: 'Aucune mission terminée.',
  },
] as const;

export function MissionsList() {
  const params = useSearchParams();
  const { agencies } = useCurrentUser();
  const period = params.get('periode') === 'passees' ? PERIODS[1] : PERIODS[0];
  const agencyNames = agencies
    .filter((agency) => agency.myRoles.includes('DRIVER'))
    .map((agency) => agency.name)
    .join(', ');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Mes missions</h1>
        <p className="text-body text-secondary">
          Les locations avec chauffeur qui vous sont confiées
          {agencyNames ? ` par ${agencyNames}` : ''}.
        </p>
      </div>

      <nav aria-label="Période" className="flex gap-2">
        {PERIODS.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            aria-current={key === period.key ? 'page' : undefined}
            className={cx(
              'rounded-full px-3 py-1.5 text-small font-medium focus-visible:outline-2 focus-visible:outline-focus',
              key === period.key
                ? 'bg-brand text-on-brand'
                : 'border border-default bg-surface text-secondary hover:bg-subtle',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      <MissionResults key={period.key} period={period.key} empty={period.empty} />
    </div>
  );
}

// Monté de nouveau à chaque changement de période (clé) : la liste repart de zéro.
function MissionResults({ period, empty }: { period: 'upcoming' | 'past'; empty: string }) {
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    (pageToLoad: number) =>
      call(
        api.GET('/api/v1/bookings/missions', { params: { query: { period, page: pageToLoad } } }),
      ),
    [period],
  );

  function show(result: Awaited<ReturnType<typeof fetchPage>>, pageToLoad: number) {
    if (!result.ok) return setFailed(true);
    setMissions((current) =>
      pageToLoad === 1 ? result.data.data : [...(current ?? []), ...result.data.data],
    );
    setTotal(result.data.total);
    setPage(pageToLoad);
  }

  async function load(pageToLoad: number) {
    show(await fetchPage(pageToLoad), pageToLoad);
  }

  useEffect(() => {
    void fetchPage(1).then((result) => show(result, 1));
    // show ne fait que ranger le résultat ; le composant est remonté à chaque filtre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage]);

  return (
    <>
      {failed && <FormAlert>Impossible de charger vos missions. Réessayez plus tard.</FormAlert>}
      {!failed && !missions && <p className="text-body text-secondary">Chargement…</p>}
      {missions?.length === 0 && (
        <p className="rounded-lg border border-default bg-surface p-5 text-body">{empty}</p>
      )}
      {missions?.map((mission) => (
        <MissionCard key={mission.id} mission={mission} linked />
      ))}
      {missions && missions.length < total && (
        <Button
          variant="secondary"
          disabled={loadingMore}
          onClick={async () => {
            setLoadingMore(true);
            await load(page + 1);
            setLoadingMore(false);
          }}
        >
          {loadingMore ? 'Chargement…' : 'Voir plus'}
        </Button>
      )}
    </>
  );
}
