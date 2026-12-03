'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import type { AuditPage } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { formatDateTime } from '@/lib/labels';
import { Pager } from '../pager';

const FILTERS = ['action', 'reference', 'actorId', 'targetId', 'from', 'to'] as const;
type Filter = (typeof FILTERS)[number];
type Filters = Partial<Record<Filter, string>>;

const fromParams = (params: URLSearchParams): Filters =>
  Object.fromEntries(
    FILTERS.map((key) => [key, params.get(key) ?? '']).filter(([, value]) => value),
  ) as Filters;

const hasDetails = (metadata: unknown) =>
  metadata !== null &&
  metadata !== undefined &&
  !(typeof metadata === 'object' && Object.keys(metadata).length === 0);

// Journal d'audit (CU-ADM-04) : actions des comptes et de l'équipe, filtrées par type d'action,
// référence de réservation ou de litige, compte, cible et période. Les filtres sont dans l'adresse.
export function AuditLog() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const applied = fromParams(params);
  const appliedKey = new URLSearchParams(applied as Record<string, string>).toString();
  const page = Number(params.get('page') ?? '1') || 1;
  const [draft, setDraft] = useState<Filters>(applied);
  const [data, setData] = useState<AuditPage | null>(null);
  const [errors, setErrors] = useState<{ form?: string; fields: Record<string, string> }>({
    fields: {},
  });

  useEffect(() => {
    let current = true;
    const query = Object.fromEntries(new URLSearchParams(appliedKey)) as Filters;
    void call(api.GET('/api/v1/admin/audit', { params: { query: { ...query, page } } })).then(
      (result) => {
        if (!current) return;
        if (!result.ok) return setErrors(toFormErrors(result.error, [...FILTERS]));
        setErrors({ fields: {} });
        setData(result.data);
      },
    );
    return () => {
      current = false;
    };
  }, [appliedKey, page]);

  const go = (filters: Filters, nextPage = 1) => {
    const query = new URLSearchParams(
      Object.entries(filters).filter(([, value]) => value?.trim()) as [string, string][],
    );
    if (nextPage > 1) query.set('page', String(nextPage));
    router.push(query.size ? `${pathname}?${query.toString()}` : pathname);
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setData(null);
    go(
      Object.fromEntries(
        Object.entries(draft).map(([key, value]) => [key, value?.trim() ?? '']),
      ) as Filters,
    );
  }

  const field = (key: Filter, label: string, props: { type?: string; hint?: string } = {}) => (
    <TextField
      label={label}
      type={props.type ?? 'text'}
      hint={props.hint}
      value={draft[key] ?? ''}
      onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      error={errors.fields[key]}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Journal d’audit</h1>
        <p className="text-body text-secondary">
          Chaque action sensible, des comptes comme de l’équipe, du plus récent au plus ancien.
        </p>
      </div>
      <Card title="Filtres">
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {field('action', 'Type d’action', { hint: 'Ou son début : « dispute. », « admin. »' })}
            {field('reference', 'Référence', { hint: 'Réservation (DH-…) ou litige (LIT-…)' })}
            {field('from', 'Depuis le', { type: 'date' })}
            {field('to', 'Avant le', { type: 'date' })}
            {field('actorId', 'Compte (identifiant)')}
            {field('targetId', 'Cible (identifiant)')}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm">
              Filtrer
            </Button>
            {Object.keys(applied).length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDraft({});
                  setData(null);
                  go({});
                }}
              >
                Effacer les filtres
              </Button>
            )}
          </div>
        </form>
      </Card>
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      {!errors.form && !data && <p className="text-body text-secondary">Chargement…</p>}
      {data && (
        <Card title={`Événements (${data.total})`}>
          {data.data.length === 0 ? (
            <p className="text-body text-secondary">Aucun événement.</p>
          ) : (
            <ol className="flex flex-col" aria-label="Événements">
              {data.data.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-col gap-1 border-t border-default py-3 first:border-t-0"
                >
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <code className="text-small font-medium">{entry.action}</code>
                    <span className="text-caption text-secondary">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </span>
                  <span className="text-small text-secondary">
                    Par {entry.actor ?? 'le système'}
                    {entry.targetType && ` · ${entry.targetType} ${entry.targetId ?? ''}`}
                    {entry.ipAddress && ` · ${entry.ipAddress}`}
                  </span>
                  {hasDetails(entry.metadata) && (
                    <details className="text-caption">
                      <summary className="cursor-pointer text-secondary">Détails</summary>
                      <pre className="mt-1 overflow-x-auto rounded-sm bg-subtle p-2">
                        {JSON.stringify(entry.metadata, null, 2)}
                      </pre>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          )}
          <Pager
            page={page}
            total={data.total}
            pageSize={data.pageSize}
            onPage={(next) => go(applied, next)}
          />
        </Card>
      )}
    </div>
  );
}
