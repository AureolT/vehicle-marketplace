'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { PhoneInput } from '@/components/ui/phone-input';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { apiMessage, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';
import { formatDate, formatDateTime } from '@/lib/labels';
import {
  heldAgencies,
  type MobileNetwork,
  NETWORKS,
  networkLabels,
  type Payout,
  type PayoutAccountState,
  type PayoutList,
  payoutReasonLabels,
  payoutStatusLabels,
} from '@/lib/payments';
import { formatFcfa } from '@/lib/vehicles';

const statusTones: Record<Payout['status'], string> = {
  WAITING: 'bg-info-subtle text-info',
  READY: 'bg-subtle text-secondary',
  SENT: 'bg-info-subtle text-info',
  SUCCEEDED: 'bg-success-subtle text-success',
  ACTION_REQUIRED: 'bg-danger-subtle text-danger',
};

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4">
      <span className="text-small text-secondary">{label}</span>
      <span className="text-h2">{value}</span>
      {hint && <span className="text-caption text-secondary">{hint}</span>}
    </div>
  );
}

function PayoutRow({ payout }: { payout: Payout }) {
  const details = [
    `brut ${formatFcfa(payout.grossAmount)}`,
    payout.commissionAmount > 0 && `commission ${formatFcfa(payout.commissionAmount)}`,
    payout.withheldAmount > 0 && `retenue ${formatFcfa(payout.withheldAmount)}`,
    payout.feeAmount > 0 && `frais ${formatFcfa(payout.feeAmount)}`,
  ].filter(Boolean);
  const waiting =
    payout.status === 'WAITING'
      ? 'En attente de votre compte de versement'
      : payout.holdUntil && payout.status === 'READY'
        ? `Part après le délai de sécurité, le ${formatDateTime(payout.holdUntil)}`
        : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-default py-3 first:border-t-0 first:pt-0">
      <span className="flex flex-col">
        <span className="text-small font-medium">
          {payout.vehicle} · {payoutReasonLabels[payout.reason]}
        </span>
        <span className="text-caption text-secondary">
          {formatDate(payout.completedAt ?? payout.createdAt)} · {payout.bookingReference}
          {details.length > 0 ? ` · ${details.join(', ')}` : ''}
        </span>
        {waiting && <span className="text-caption text-secondary">{waiting}</span>}
        {payout.failure && <span className="text-caption text-danger">{payout.failure}</span>}
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="text-small font-semibold">{formatFcfa(payout.amount)}</span>
        <span
          className={cx(
            'rounded-full px-2 py-0.5 text-caption font-medium',
            statusTones[payout.status],
          )}
        >
          {payoutStatusLabels[payout.status]}
        </span>
      </span>
    </li>
  );
}

function AccountForm({
  query,
  state,
  onSaved,
}: {
  query: { agencyId?: string };
  state: PayoutAccountState;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [network, setNetwork] = useState<MobileNetwork>(state.account?.network ?? 'MTN');
  const [codeSent, setCodeSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const result = await call(api.POST('/api/v1/payouts/account/code', { params: { query } }));
    setBusy(false);
    if (result.ok) setCodeSent(result.data.message);
    else setError(apiMessage(result.error));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!codeSent) {
      await sendCode();
      return;
    }
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const result = await call(
      api.PUT('/api/v1/payouts/account', {
        params: { query },
        body: {
          network,
          phone: String(form.get('phone') ?? ''),
          holderName: String(form.get('holderName') ?? ''),
          code: String(form.get('code') ?? '').trim(),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      const errors = toFormErrors(result.error, ['phone', 'holderName', 'code']);
      setFields(errors.fields);
      setError(errors.form ?? null);
      return;
    }
    toast(
      result.data.pending
        ? `Compte enregistré : vos versements partiront vers lui à partir du ${formatDateTime(result.data.usableFrom)}.`
        : 'Compte de versement enregistré.',
    );
    onSaved();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-small font-medium">Réseau</legend>
        {NETWORKS.map((value) => (
          <label key={value} className="flex items-center gap-2 text-body">
            <input
              type="radio"
              name="network"
              value={value}
              checked={network === value}
              onChange={() => setNetwork(value)}
              className="size-4 accent-[var(--color-bg-brand)]"
            />
            {networkLabels[value]}
          </label>
        ))}
      </fieldset>
      <PhoneInput
        label="Numéro qui recevra les versements"
        name="phone"
        required
        error={fields.phone}
      />
      <TextField
        label="Nom du titulaire du compte Mobile Money"
        name="holderName"
        required
        minLength={2}
        maxLength={120}
        error={fields.holderName}
      />
      {codeSent && (
        <TextField
          label="Code reçu par SMS"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="\d{6}"
          maxLength={6}
          hint={codeSent}
          error={fields.code}
        />
      )}
      {error && <FormAlert>{error}</FormAlert>}
      <p className="text-caption text-secondary">
        Le code est envoyé par SMS sur votre numéro vérifié
        {state.codePhone ? ` (${state.codePhone})` : ''}, jamais sur le numéro saisi.
        {state.account
          ? ` Après un changement, les versements attendent ${state.holdHours} h avant de partir vers le nouveau compte.`
          : ''}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy}>
          {codeSent ? 'Enregistrer le compte' : 'Recevoir un code'}
        </Button>
        {codeSent && (
          <Button type="button" variant="ghost" onClick={() => void sendCode()} disabled={busy}>
            Renvoyer le code
          </Button>
        )}
      </div>
    </form>
  );
}

export function PayoutsPage() {
  const { user, agencies } = useCurrentUser();
  const params = useSearchParams();
  const held = heldAgencies(agencies);
  const isOwner = user.roles.includes('OWNER');
  const agencyId = params.get('agence') ?? (isOwner ? undefined : held[0]?.id);
  const query = agencyId ? { agencyId } : {};
  const [list, setList] = useState<PayoutList | null>(null);
  const [state, setState] = useState<PayoutAccountState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const scope = agencyId ? { agencyId } : {};
    void Promise.all([
      call(api.GET('/api/v1/payouts', { params: { query: scope } })),
      call(api.GET('/api/v1/payouts/account', { params: { query: scope } })),
    ]).then(([payouts, account]) => {
      if (payouts.ok && account.ok) {
        setList(payouts.data);
        setState(account.data);
        setFailed(null);
      } else
        setFailed(apiMessage(payouts.ok ? (account as { error: unknown }).error : payouts.error));
    });
  }, [agencyId, version]);

  const scopes = [
    ...(isOwner ? [{ href: '/compte/versements', label: 'Mes véhicules', active: !agencyId }] : []),
    ...held.map((agency) => ({
      href: `/compte/versements?agence=${agency.id}`,
      label: agency.name,
      active: agencyId === agency.id,
    })),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">Versements</h1>
        <p className="text-body text-secondary">
          Chaque location est versée au départ, une fois l’état des lieux signé des deux côtés,
          commission déduite. Visible par le titulaire uniquement.
        </p>
      </div>
      {scopes.length > 1 && (
        <nav aria-label="Bénéficiaire" className="flex flex-wrap gap-2">
          {scopes.map((scope) => (
            <Link
              key={scope.href}
              href={scope.href}
              aria-current={scope.active ? 'page' : undefined}
              className={cx(
                'rounded-full border px-3 py-1 text-small font-medium',
                scope.active
                  ? 'border-brand bg-brand-subtle text-brand'
                  : 'border-default text-secondary',
              )}
            >
              {scope.label}
            </Link>
          ))}
        </nav>
      )}

      {failed && <FormAlert>{failed}</FormAlert>}
      {!failed && (!list || !state) && <p className="text-body text-secondary">Chargement…</p>}

      {list && state && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Versé" value={formatFcfa(list.summary.paidAmount)} />
            <Stat label="À venir" value={formatFcfa(list.summary.pendingAmount)} />
            <Stat
              label="Retenue en attente"
              value={formatFcfa(list.summary.debtAmount)}
              hint={
                list.summary.debtAmount > 0
                  ? 'Déduite de vos prochains versements'
                  : 'Aucune retenue en attente'
              }
            />
          </div>

          <Card
            title="Compte de versement"
            description="Pour votre sécurité, tout changement est confirmé par un code SMS et signalé par e-mail."
          >
            {state.account && !editing && (
              <div className="flex flex-col gap-1">
                <span className="text-body font-medium">
                  {networkLabels[state.account.network]} · {state.account.phone}
                </span>
                <span className="text-small text-secondary">
                  Au nom de {state.account.holderName}
                </span>
                {state.account.pending && (
                  <span className="text-small text-info">
                    Utilisé pour les versements à partir du{' '}
                    {formatDateTime(state.account.usableFrom)}.
                  </span>
                )}
              </div>
            )}
            {!state.account && !editing && (
              <FormAlert tone="info">
                Ajoutez un compte Mobile Money pour recevoir vos versements.
              </FormAlert>
            )}
            {editing ? (
              <AccountForm
                key={agencyId ?? 'owner'}
                query={query}
                state={state}
                onSaved={() => {
                  setEditing(false);
                  setVersion((value) => value + 1);
                }}
              />
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => setEditing(true)}
              >
                {state.account ? 'Changer de compte' : 'Ajouter un compte de versement'}
              </Button>
            )}
          </Card>

          <Card title="Historique">
            {list.payouts.length === 0 ? (
              <p className="text-small text-secondary">
                Aucun versement pour l’instant : il apparaîtra ici au départ de votre première
                location payée.
              </p>
            ) : (
              <ul className="flex flex-col">
                {list.payouts.map((payout) => (
                  <PayoutRow key={payout.id} payout={payout} />
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
