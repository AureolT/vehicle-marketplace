'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { api, call, type VerificationReviewItem } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import {
  documentTypeLabels,
  formatDateTime,
  verificationKindLabels,
  verificationStatusLabels,
} from '@/lib/labels';

type Status = VerificationReviewItem['status'];
type Kind = VerificationReviewItem['kind'];

const STATUS_TABS: { value: Status; label: string }[] = [
  { value: 'PENDING', label: 'À examiner' },
  { value: 'APPROVED', label: 'Validés' },
  { value: 'REJECTED', label: 'Refusés' },
];

const KIND_OPTIONS = [
  { value: '', label: 'Tous les dossiers' },
  ...(Object.keys(verificationKindLabels) as Kind[]).map((kind) => ({
    value: kind,
    label: verificationKindLabels[kind],
  })),
];

export function ReviewQueue() {
  const [status, setStatus] = useState<Status>('PENDING');
  const [kind, setKind] = useState<Kind | ''>('');
  const [items, setItems] = useState<VerificationReviewItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = (cursor?: string) =>
    call(
      api.GET('/api/v1/admin/verifications', {
        params: { query: { status, kind: kind || undefined, limit: 20, cursor } },
      }),
    );

  useEffect(() => {
    let current = true;
    void fetchPage().then((result) => {
      if (!current) return;
      if (!result.ok) return setState('failed');
      setItems(result.data.data);
      setNextCursor(result.data.nextCursor);
      setState('ready');
    });
    return () => {
      current = false;
    };
    // fetchPage dépend uniquement des filtres listés.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, kind]);

  const changeFilters = (next: { status?: Status; kind?: Kind | '' }) => {
    const nextStatus = next.status ?? status;
    const nextKind = next.kind ?? kind;
    if (nextStatus === status && nextKind === kind) return;
    setState('loading');
    setStatus(nextStatus);
    setKind(nextKind);
  };

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    const result = await fetchPage(nextCursor);
    setLoadingMore(false);
    if (!result.ok) return setState('failed');
    setItems((current) => [...current, ...result.data.data]);
    setNextCursor(result.data.nextCursor);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Vérifications</h1>
        <p className="text-body text-secondary">
          Pièces d’identité, permis et dossiers d’agence envoyés pour vérification. Les plus anciens
          sont en tête de file.
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div role="tablist" aria-label="Statut des dossiers" className="flex gap-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              onClick={() => changeFilters({ status: tab.value })}
              className={cx(
                'rounded-md px-3 py-2 text-small font-medium',
                'focus-visible:outline-2 focus-visible:outline-focus',
                status === tab.value
                  ? 'bg-brand-subtle text-brand'
                  : 'text-secondary hover:bg-subtle',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <SelectField
          label="Type de dossier"
          hideLabel
          options={KIND_OPTIONS}
          value={kind}
          onChange={(event) => changeFilters({ kind: event.target.value as Kind | '' })}
          className="w-56"
        />
      </div>

      {state === 'failed' && (
        <FormAlert>Impossible de charger les dossiers. Réessayez plus tard.</FormAlert>
      )}
      {state === 'loading' && <p className="text-body text-secondary">Chargement…</p>}
      {state === 'ready' && (
        <Card title={STATUS_TABS.find((tab) => tab.value === status)?.label ?? ''}>
          {items.length === 0 ? (
            <p className="text-body text-secondary">
              {status === 'PENDING' ? 'Aucun dossier à examiner.' : 'Aucun dossier.'}
            </p>
          ) : (
            <ul className="flex flex-col">
              {items.map((item) => (
                <li key={item.id} className="border-t border-default first:border-t-0">
                  <Link
                    href={`/compte/administration/verifications/${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    <span className="flex flex-col">
                      <span className="font-medium">
                        {item.applicant.firstName} {item.applicant.lastName}
                        {item.agency && ` · ${item.agency.name}`}
                        {item.vehicle && ` · ${item.vehicle.make} ${item.vehicle.model}`}
                      </span>
                      <span className="text-small text-secondary">
                        {verificationKindLabels[item.kind]}
                        {item.documentType && ` (${documentTypeLabels[item.documentType]})`}
                      </span>
                    </span>
                    <span className="text-small text-secondary">
                      {status === 'PENDING'
                        ? `Envoyé le ${formatDateTime(item.submittedAt)}`
                        : `${verificationStatusLabels[item.status]} le ${formatDateTime(item.reviewedAt ?? item.submittedAt)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {nextCursor && (
            <Button variant="secondary" size="sm" loading={loadingMore} onClick={loadMore}>
              Afficher plus
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
