'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { ADMIN_HOME, adminAccountPath, type InvitationDetail } from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { formatDate, formatDateTime } from '@/lib/labels';
import { InvitationStatus } from '../invitation-status';

export function InvitationDetailView() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const [invitation, setInvitation] = useState<InvitationDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void call(api.GET('/api/v1/admin/invitations/{id}', { params: { path: { id } } })).then(
      (result) => (result.ok ? setInvitation(result.data) : setFailed(true)),
    );
  }, [id]);

  async function disable() {
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/admin/invitations/{id}/disable', { params: { path: { id } } }),
    );
    setBusy(false);
    setConfirming(false);
    if (!result.ok) return setError(apiMessage(result.error));
    setInvitation((current) => current && { ...current, ...result.data });
    toast('Code désactivé : il ne crée plus de compte.');
  }

  if (failed) return <FormAlert>Code introuvable.</FormAlert>;
  if (!invitation) return <p className="text-body text-secondary">Chargement…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`${ADMIN_HOME}/invitations`}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Invitations
        </Link>
        <h1 className="flex flex-wrap items-center gap-3 text-h2">
          {invitation.label} <InvitationStatus status={invitation.status} />
        </h1>
      </div>
      <Card title="Code">
        <dl className="grid gap-x-6 gap-y-2 text-small sm:grid-cols-[auto_1fr]">
          <dt className="text-secondary">Se termine par</dt>
          <dd className="font-mono">{invitation.hint}</dd>
          <dt className="text-secondary">Comptes créés</dt>
          <dd>
            {invitation.usedCount} sur {invitation.maxUses}
          </dd>
          <dt className="text-secondary">Valable jusqu’au</dt>
          <dd>{formatDate(invitation.expiresAt)}</dd>
          <dt className="text-secondary">Créé le</dt>
          <dd>{formatDateTime(invitation.createdAt)}</dd>
          {invitation.disabledAt && (
            <>
              <dt className="text-secondary">Désactivé le</dt>
              <dd>{formatDateTime(invitation.disabledAt)}</dd>
            </>
          )}
        </dl>
        {error && <FormAlert>{error}</FormAlert>}
        {!invitation.disabledAt &&
          (confirming ? (
            <div className="flex flex-col gap-2">
              <p className="text-small text-secondary">
                Le code ne créera plus de compte. Les comptes déjà créés ne changent pas.
              </p>
              <div className="flex gap-2">
                <Button size="sm" loading={busy} onClick={() => void disable()}>
                  Confirmer la désactivation
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              className="self-start"
              onClick={() => setConfirming(true)}
            >
              Désactiver le code
            </Button>
          ))}
      </Card>
      <Card title="Comptes créés avec ce code">
        {invitation.accounts.length === 0 ? (
          <p className="text-small text-secondary">Aucun pour l’instant.</p>
        ) : (
          <ul className="flex flex-col">
            {invitation.accounts.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap justify-between gap-2 border-t border-default py-2 text-small first:border-t-0"
              >
                <Link
                  href={adminAccountPath(account.id)}
                  className="font-medium text-brand underline-offset-4 hover:underline"
                >
                  {account.firstName} {account.lastName}
                </Link>
                <span className="text-secondary">
                  {account.email} · {formatDateTime(account.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
