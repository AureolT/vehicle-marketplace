'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DisputeStatusBadge } from '@/components/disputes/dispute-thread';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { adminDisputePath, type DisputePage, type DisputeSummary } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import { cx } from '@/lib/cx';
import { disputeReasonLabels } from '@/lib/disputes';
import { formatDateTime } from '@/lib/labels';
import { formatFcfa } from '@/lib/vehicles';

type State = 'open' | 'closed';

const TABS: { value: State; label: string }[] = [
  { value: 'open', label: 'À traiter' },
  { value: 'closed', label: 'Clos' },
];

function deadline(dispute: DisputeSummary): { text: string; late: boolean } {
  if (dispute.closedAt) {
    return {
      text: `${dispute.status === 'WITHDRAWN' ? 'Retiré' : 'Tranché'} le ${formatDateTime(dispute.closedAt)}`,
      late: false,
    };
  }
  if (dispute.overdue) {
    return { text: `Décision en retard (due le ${formatDeadline(dispute.decideBy)})`, late: true };
  }
  if (dispute.status === 'OPEN') {
    return {
      text: `Réponse de l’autre partie attendue avant le ${formatDeadline(dispute.respondBy)}`,
      late: false,
    };
  }
  return { text: `Décision due le ${formatDeadline(dispute.decideBy)}`, late: false };
}

// File des litiges (CU-LIT-02) : par date de décision visée, ou les litiges clos.
export function DisputeQueue() {
  const [state, setState] = useState<State>('open');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DisputePage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    void call(api.GET('/api/v1/admin/disputes', { params: { query: { state, page } } })).then(
      (result) => {
        if (!current) return;
        if (!result.ok) return setFailed(true);
        setData(result.data);
      },
    );
    return () => {
      current = false;
    };
  }, [state, page]);

  const pages = data ? Math.max(Math.ceil(data.total / data.pageSize), 1) : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Litiges</h1>
        <p className="text-body text-secondary">
          Les décisions les plus proches de leur échéance sont en tête de file.
        </p>
      </div>
      <div role="tablist" aria-label="Litiges" className="flex gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={state === tab.value}
            onClick={() => {
              if (tab.value === state) return;
              setData(null);
              setPage(1);
              setState(tab.value);
            }}
            className={cx(
              'rounded-md px-3 py-2 text-small font-medium',
              'focus-visible:outline-2 focus-visible:outline-focus',
              state === tab.value ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {failed && <FormAlert>Impossible de charger les litiges. Réessayez plus tard.</FormAlert>}
      {!failed && !data && <p className="text-body text-secondary">Chargement…</p>}
      {data && (
        <Card title={`${TABS.find((tab) => tab.value === state)!.label} (${data.total})`}>
          {data.data.length === 0 ? (
            <p className="text-body text-secondary">
              {state === 'open' ? 'Aucun litige à traiter.' : 'Aucun litige clos.'}
            </p>
          ) : (
            <ul className="flex flex-col">
              {data.data.map((dispute) => {
                const due = deadline(dispute);
                return (
                  <li key={dispute.id} className="border-t border-default first:border-t-0">
                    <Link
                      href={adminDisputePath(dispute.id)}
                      className="flex flex-col gap-1 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">
                          {dispute.reference} · {disputeReasonLabels[dispute.reason]}
                        </span>
                        <DisputeStatusBadge status={dispute.status} />
                      </span>
                      <span className="text-small text-secondary">
                        {dispute.vehicle} · {dispute.bookingReference} · {dispute.renter}{' '}
                        (locataire) et {dispute.owner} (loueur)
                        {dispute.contestedAmount > 0 &&
                          ` · ${formatFcfa(dispute.contestedAmount)} contestés`}
                      </span>
                      <span
                        className={cx(
                          'text-caption',
                          due.late ? 'font-medium text-danger' : 'text-secondary',
                        )}
                      >
                        {due.text}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Page précédente
              </Button>
              <span className="text-small text-secondary">
                Page {page} sur {pages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                Page suivante
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
