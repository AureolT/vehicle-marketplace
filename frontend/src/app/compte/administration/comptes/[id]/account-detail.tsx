'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import {
  accountStatusLabels,
  ADMIN_HOME,
  adminDisputePath,
  type AdminUserDetail,
  auditPath,
  reviewStatusLabels,
} from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { type DisputeReason, disputeReasonLabels, disputeStatusLabels } from '@/lib/disputes';
import { agencyRoleLabels, agencyStatusLabels, formatDateTime, roleLabels } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';
import { vehicleStatusLabels } from '@/lib/vehicles';
import { ReasonForm } from '../../reason-form';
import { StatusBadge } from '../../status-badge';

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-small text-secondary">{label}</dt>
          <dd className="text-small">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const verified = (yes: boolean) => (yes ? 'confirmé' : 'non confirmé');
const verification = (status: AdminUserDetail['verification']['identity']) =>
  status ? reviewStatusLabels[status] : 'Jamais envoyée';
const counts = ({ active, completed, total }: AdminUserDetail['bookings']['asRenter']) =>
  total === 0 ? 'Aucune' : `${total} au total · ${active} en cours · ${completed} terminées`;

function StatusCard({
  user,
  self,
  onChanged,
}: {
  user: AdminUserDetail;
  self: boolean;
  onChanged: (next: AdminUserDetail) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const suspended = user.status === 'SUSPENDED';
  const deleted = user.status === 'DELETED';

  return (
    <Card
      title="Statut du compte"
      description={
        deleted
          ? user.erasedAt
            ? `Supprimé ; données personnelles effacées le ${formatDateTime(user.erasedAt)}.`
            : `Suppression demandée le ${formatDateTime(user.deletionRequestedAt!)} : données personnelles effacées 30 jours plus tard.`
          : suspended
            ? `Suspendu le ${formatDateTime(user.suspendedAt!)} : « ${user.suspensionReason} ».`
            : undefined
      }
    >
      <StatusBadge tone={suspended || deleted ? 'danger' : 'success'}>
        {accountStatusLabels[user.status]}
      </StatusBadge>
      {deleted ? null : self ? (
        <p className="text-small text-secondary">
          Vous ne pouvez pas modifier votre propre compte.
        </p>
      ) : open ? (
        <ReasonForm
          label={
            suspended ? 'Motif de la réactivation' : 'Motif de la suspension, envoyé au compte'
          }
          submitLabel={suspended ? 'Réactiver le compte' : 'Suspendre le compte'}
          notice={
            suspended
              ? 'Le compte pourra de nouveau se connecter et ses annonces publiées réapparaîtront.'
              : 'Ses sessions sont fermées, les demandes qu’il a reçues sont refusées et celles qu’il a envoyées sont retirées. Les réservations déjà payées se poursuivent ; ses annonces et son profil ne sont plus visibles.'
          }
          onSubmit={(reason) =>
            call(
              api.PATCH('/api/v1/admin/users/{id}/status', {
                params: { path: { id: user.id } },
                body: { status: suspended ? 'ACTIVE' : 'SUSPENDED', reason },
              }),
            )
          }
          onDone={(next) => {
            setOpen(false);
            toast(suspended ? 'Compte réactivé.' : 'Compte suspendu.');
            onChanged({ ...user, ...next });
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <Button
          variant={suspended ? 'primary' : 'secondary'}
          size="sm"
          className="w-fit"
          onClick={() => setOpen(true)}
        >
          {suspended ? 'Réactiver' : 'Suspendre'}
        </Button>
      )}
    </Card>
  );
}

// Demandes reçues hors de l'application (CU-DON-01, variantes A et B) : copie des données, suppression à la
// demande de la personne, annulation tant que l'effacement n'a pas eu lieu.
function PersonalDataCard({
  user,
  self,
  onChanged,
}: {
  user: AdminUserDetail;
  self: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<'export' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deleted = user.status === 'DELETED';

  async function run(kind: 'export' | 'cancel') {
    setBusy(kind);
    setError(null);
    const params = { params: { path: { id: user.id } } };
    const result =
      kind === 'export'
        ? await call(api.POST('/api/v1/admin/users/{id}/data-export', params))
        : await call(api.POST('/api/v1/admin/users/{id}/deletion/cancel', params));
    setBusy(null);
    if (!result.ok) return setError(apiMessage(result.error));
    if (kind === 'export') {
      toast('Copie demandée : le compte recevra un e-mail quand elle sera prête.');
    } else {
      toast('Suppression annulée : le compte est de nouveau actif.');
      onChanged();
    }
  }

  if (user.erasedAt) return null;
  return (
    <Card
      title="Données personnelles"
      description="Pour une demande reçue hors de l’application, après avoir vérifié l’identité de la personne."
    >
      {error && <FormAlert>{error}</FormAlert>}
      {deleted ? (
        <Button
          size="sm"
          className="w-fit"
          loading={busy === 'cancel'}
          onClick={() => void run('cancel')}
        >
          Annuler la suppression
        </Button>
      ) : self ? (
        <p className="text-small text-secondary">
          Pour votre propre compte, passez par « Mes données » dans votre profil.
        </p>
      ) : deleting ? (
        <ReasonForm
          label="Comment la demande a été reçue et l’identité vérifiée"
          submitLabel="Supprimer le compte"
          notice="Mêmes effets que la suppression par la personne : connexion impossible, demandes en attente refusées ou retirées, données personnelles effacées 30 jours plus tard."
          onSubmit={(reason) =>
            call(
              api.POST('/api/v1/admin/users/{id}/deletion', {
                params: { path: { id: user.id } },
                body: { reason },
              }),
            )
          }
          onDone={() => {
            setDeleting(false);
            toast('Compte supprimé à la demande de la personne.');
            onChanged();
          }}
          onCancel={() => setDeleting(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={busy === 'export'}
            onClick={() => void run('export')}
          >
            Préparer une copie des données
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setDeleting(true)}>
            Supprimer à sa demande
          </Button>
        </div>
      )}
    </Card>
  );
}

// Fiche d'un compte (CU-ADM-04) : identité, vérifications, activité, litiges et signalements, puis la
// suspension avec un motif. Ni mot de passe, ni code, ni numéro de compte de versement.
export function AccountDetail() {
  const { id } = useParams<{ id: string }>();
  const { user: me } = useCurrentUser();
  const [user, setUser] = useState<AdminUserDetail | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void call(api.GET('/api/v1/admin/users/{id}', { params: { path: { id } } })).then((result) =>
      result.ok ? setUser(result.data) : setFailed(true),
    );
  }, [id]);
  useEffect(load, [load]);

  const back = (
    <Link
      href={`${ADMIN_HOME}/comptes`}
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      Retour aux comptes
    </Link>
  );
  if (failed) {
    return (
      <div className="flex flex-col gap-3">
        <FormAlert>Compte introuvable.</FormAlert>
        {back}
      </div>
    );
  }
  if (!user) return <p className="text-body text-secondary">Chargement…</p>;
  const vehicles = Object.entries(user.vehicles).filter(([, count]) => count > 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        {back}
        <h1 className="text-h1">
          {user.firstName} {user.lastName}
        </h1>
        <p className="text-small text-secondary">
          {user.roles.map((role) => roleLabels[role]).join(', ')} · inscrit le{' '}
          {formatDateTime(user.createdAt)}
        </p>
      </div>

      <StatusCard user={user} self={user.id === me.id} onChanged={setUser} />
      <PersonalDataCard user={user} self={user.id === me.id} onChanged={load} />

      <Card title="Identité">
        <Facts
          items={[
            ['E-mail', `${user.email} (${verified(user.emailVerified)})`],
            [
              'Mobile',
              user.phone
                ? `${formatPhone(user.phone)} (${verified(user.phoneVerified)})`
                : 'Non renseigné',
            ],
            ['Connexion', user.hasPassword ? 'Mot de passe' : 'Google uniquement'],
            ['Pièce d’identité', verification(user.verification.identity)],
            ['Permis', verification(user.verification.driverLicense)],
          ]}
        />
      </Card>

      <Card title="Activité">
        <Facts
          items={[
            ['Réservations comme locataire', counts(user.bookings.asRenter)],
            ['Réservations comme propriétaire', counts(user.bookings.asOwner)],
            ['Annulations du propriétaire (90 jours)', String(user.ownerCancellations90Days)],
            [
              'Annonces',
              vehicles.length
                ? vehicles
                    .map(
                      ([status, count]) =>
                        `${count} ${(vehicleStatusLabels as Record<string, string>)[status]?.toLowerCase() ?? status}`,
                    )
                    .join(', ')
                : 'Aucune',
            ],
            [
              'Agences',
              user.agencies.length
                ? user.agencies
                    .map(
                      (agency) =>
                        `${agency.name} (${agencyRoleLabels[agency.role].toLowerCase()}, ${agencyStatusLabels[agency.status].toLowerCase()})`,
                    )
                    .join(', ')
                : 'Aucune',
            ],
            [
              'Signalements',
              `${user.reports.onTheirReviews} reçu${user.reports.onTheirReviews > 1 ? 's' : ''} sur ses avis · ${user.reports.made} fait${user.reports.made > 1 ? 's' : ''}`,
            ],
          ]}
        />
        <Link
          href={auditPath({ actorId: user.id })}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Ses actions au journal d’audit
        </Link>
      </Card>

      <Card title="Litiges">
        {user.disputes.length === 0 ? (
          <p className="text-small text-secondary">Aucun litige.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {user.disputes.map((dispute) => (
              <li key={dispute.id} className="text-small">
                <Link
                  href={adminDisputePath(dispute.id)}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  {dispute.reference}
                </Link>{' '}
                <span className="text-secondary">
                  · {disputeReasonLabels[dispute.reason as DisputeReason] ?? dispute.reason} ·
                  réservation {dispute.bookingReference} · ouvert par{' '}
                  {dispute.openedBy === 'RENTER' ? 'le locataire' : 'le loueur'} le{' '}
                  {formatDateTime(dispute.createdAt)} ·{' '}
                  {(disputeStatusLabels as Record<string, string>)[dispute.status] ??
                    dispute.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
