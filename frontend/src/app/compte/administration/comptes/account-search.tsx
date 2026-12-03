'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { accountStatusLabels, adminAccountPath, type AdminUser } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { roleLabels } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { StatusBadge } from '../status-badge';

const PAGE = 20;

// Comptes (CU-ADM-04) : recherche par numéro, e-mail, prénom ou nom, puis la fiche.
export function AccountSearch() {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = (cursor?: string) =>
    call(
      api.GET('/api/v1/admin/users', {
        params: { query: { limit: PAGE, search: search || undefined, cursor } },
      }),
    );

  useEffect(() => {
    let current = true;
    void fetchPage().then((result) => {
      if (!current) return;
      if (!result.ok) return setFailed(true);
      setUsers(result.data.data);
      setNextCursor(result.data.nextCursor);
    });
    return () => {
      current = false;
    };
    // fetchPage ne dépend que de la recherche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = draft.trim();
    if (value.length === 1) return setError('Saisissez 2 caractères au moins.');
    setError(null);
    if (value === search) return;
    setUsers(null);
    setFailed(false);
    setSearch(value);
  }

  async function loadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    const result = await fetchPage(nextCursor);
    setLoadingMore(false);
    if (!result.ok) return setFailed(true);
    setUsers((current) => [...(current ?? []), ...result.data.data]);
    setNextCursor(result.data.nextCursor);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Comptes</h1>
        <p className="text-body text-secondary">
          Recherchez un compte par son numéro, son e-mail, son prénom ou son nom. Les plus récents
          sont en tête.
        </p>
      </div>
      <form
        onSubmit={submit}
        role="search"
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <TextField
          label="Rechercher un compte"
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          error={error ?? undefined}
          className="flex-1"
        />
        <Button type="submit" variant="secondary" className="sm:mb-0">
          Rechercher
        </Button>
      </form>

      {failed && <FormAlert>Impossible de charger les comptes. Réessayez plus tard.</FormAlert>}
      {!failed && !users && <p className="text-body text-secondary">Chargement…</p>}
      {users && (
        <Card title={search ? `Résultats pour « ${search} »` : 'Derniers comptes'}>
          {users.length === 0 ? (
            <p className="text-body text-secondary">Aucun compte trouvé.</p>
          ) : (
            <ul className="flex flex-col" aria-label="Comptes">
              {users.map((user) => (
                <li key={user.id} className="border-t border-default first:border-t-0">
                  <Link
                    href={adminAccountPath(user.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-sm py-3 hover:text-brand focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    <span className="flex flex-col">
                      <span className="font-medium">
                        {user.firstName} {user.lastName}
                      </span>
                      <span className="text-small text-secondary">
                        {user.email}
                        {user.phone && ` · ${formatPhone(user.phone)}`} ·{' '}
                        {user.roles.map((role) => roleLabels[role]).join(', ')}
                      </span>
                    </span>
                    {user.status === 'SUSPENDED' && (
                      <StatusBadge tone="danger">{accountStatusLabels.SUSPENDED}</StatusBadge>
                    )}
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
