'use client';

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import {
  type ActionRequiredTransfer,
  type AdminMoney,
  type AdminTransfer,
  age,
  labelOf,
  paymentMethodLabels,
  type SetAsidePayment,
  transferReasonLabels,
  waitingForLabels,
} from '@/lib/admin';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { formatDateTime } from '@/lib/labels';
import { networkLabels, refundStatusLabels } from '@/lib/payments';
import { formatFcfa } from '@/lib/vehicles';

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-default bg-surface p-4">
      <dt className="text-caption text-secondary">{label}</dt>
      <dd className="text-h3">{value}</dd>
      {hint && <dd className="text-caption text-secondary">{hint}</dd>}
    </div>
  );
}

const account = (transfer: AdminTransfer) =>
  transfer.network
    ? `${networkLabels[transfer.network]}${transfer.phone ? ` · ${transfer.phone}` : ''}`
    : 'Réseau pas encore choisi';

function TransferFacts({ transfer }: { transfer: AdminTransfer }) {
  return (
    <p className="text-caption text-secondary">
      {transfer.kind === 'REFUND' ? 'Remboursement' : 'Versement'} ·{' '}
      {labelOf(transferReasonLabels, transfer.reason)} · réservation {transfer.bookingReference} ·{' '}
      {account(transfer)}
    </p>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 border-t border-default pt-3 first:border-t-0 first:pt-0">
      {children}
    </li>
  );
}

function ActionRequiredRow({
  transfer,
  onChanged,
}: {
  transfer: ActionRequiredTransfer;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/admin/transfers/{id}/retry', { params: { path: { id: transfer.id } } }),
    );
    setBusy(false);
    if (!result.ok) return setError(apiMessage(result.error));
    toast(`Virement à ${transfer.recipient} relancé.`);
    onChanged();
  }

  return (
    <Row>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {transfer.recipient} · {formatFcfa(transfer.amount)}
        </span>
        <span className="text-caption text-secondary">
          {transfer.attempts} essai{transfer.attempts > 1 ? 's' : ''} · depuis{' '}
          {age(transfer.createdAt)}
        </span>
      </div>
      <TransferFacts transfer={transfer} />
      {(transfer.failure ?? transfer.waitingFor) && (
        <p className="text-small text-danger">
          {transfer.failure ?? labelOf(waitingForLabels, transfer.waitingFor!)}
        </p>
      )}
      {transfer.retryable ? (
        <Button size="sm" variant="secondary" className="w-fit" loading={busy} onClick={retry}>
          Relancer
        </Button>
      ) : (
        transfer.blockedBy && <p className="text-small text-secondary">{transfer.blockedBy}</p>
      )}
      {error && <FormAlert>{error}</FormAlert>}
    </Row>
  );
}

function WaitingGroup({
  group,
  onChanged,
}: {
  group: AdminMoney['waiting'][number];
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const network = group.network;

  async function retryAll() {
    if (!network) return;
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/admin/transfers/retry-waiting', { body: { network } }),
    );
    setBusy(false);
    if (!result.ok) return setError(apiMessage(result.error));
    toast(
      `${result.data.retried} virement${result.data.retried > 1 ? 's' : ''} ${networkLabels[network]} relancé${result.data.retried > 1 ? 's' : ''}.`,
    );
    onChanged();
  }

  return (
    <Row>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {network ? networkLabels[network] : 'Sans réseau'} · {group.count} virement
          {group.count > 1 ? 's' : ''}
        </span>
        <span className="text-small">Solde nécessaire : {formatFcfa(group.totalAmount)}</span>
      </div>
      <p className="text-caption text-secondary">
        Le plus ancien attend depuis {age(group.oldestAt)}.
      </p>
      <ul className="flex flex-col gap-1">
        {group.transfers.map((transfer) => (
          <li key={transfer.id} className="text-small">
            {transfer.recipient} · {formatFcfa(transfer.amount)} ·{' '}
            {labelOf(transferReasonLabels, transfer.reason)} · {transfer.bookingReference}
          </li>
        ))}
      </ul>
      {network && (
        <Button size="sm" variant="secondary" className="w-fit" loading={busy} onClick={retryAll}>
          Solde rechargé : relancer
        </Button>
      )}
      {error && <FormAlert>{error}</FormAlert>}
    </Row>
  );
}

function SetAsideRow({ payment, onChanged }: { payment: SetAsidePayment; onChanged: () => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const received = `${payment.receivedAmount.toLocaleString('fr-FR')} ${payment.receivedCurrency}`;

  async function refund() {
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/admin/payments/{id}/refund', { params: { path: { id: payment.id } } }),
    );
    setBusy(false);
    if (!result.ok) return setError(apiMessage(result.error));
    toast(`Remboursement de ${payment.renter} lancé.`);
    onChanged();
  }

  return (
    <Row>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">
          {payment.renter} · reçu {received}, attendu {formatFcfa(payment.expectedAmount)}
        </span>
        <span className="text-caption text-secondary">{formatDateTime(payment.receivedAt)}</span>
      </div>
      <p className="text-caption text-secondary">
        Réservation {payment.bookingReference} · {labelOf(paymentMethodLabels, payment.method)}
        {payment.network && ` · ${networkLabels[payment.network]}`}
        {payment.phone && ` · ${payment.phone}`}
      </p>
      {payment.refunded ? (
        <p className="text-small text-secondary">
          Remboursement{' '}
          {payment.refundStatus
            ? labelOf(refundStatusLabels, payment.refundStatus).toLowerCase()
            : 'lancé'}
          .
        </p>
      ) : confirming ? (
        <div className="flex flex-col gap-2 rounded-md border border-default px-3 py-2">
          <p className="text-small">
            Rendre les {received} reçus à {payment.renter} ? Le locataire est prévenu ; il pourra
            payer de nouveau le bon montant.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="sm" loading={busy} onClick={refund}>
              Confirmer le remboursement
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirming(false)}
            >
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="w-fit" onClick={() => setConfirming(true)}>
          Rembourser
        </Button>
      )}
      {error && <FormAlert>{error}</FormAlert>}
    </Row>
  );
}

// Argent (CU-ADM-03) : virements à corriger ou en attente de solde, paiements mis de côté et soldes
// négatifs. Les numéros sont masqués ; chaque action est inscrite au journal d'audit.
export function MoneyOverview() {
  const [data, setData] = useState<AdminMoney | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void call(api.GET('/api/v1/admin/money')).then((result) =>
      result.ok ? setData(result.data) : setFailed(true),
    );
  }, []);
  useEffect(load, [load]);

  if (failed) {
    return <FormAlert>Impossible de charger les virements. Réessayez plus tard.</FormAlert>;
  }
  if (!data) return <p className="text-body text-secondary">Chargement…</p>;
  const { today } = data;
  const pendingAside = data.setAsidePayments.filter((payment) => !payment.refunded).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Argent</h1>
        <p className="text-body text-secondary">
          Les virements partent seuls. Ici, ceux qui demandent une action. Relancer ne peut jamais
          payer deux fois.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat
          label="Reçu aujourd’hui"
          value={formatFcfa(today.paidAmount)}
          hint={`${today.paidCount} paiement${today.paidCount > 1 ? 's' : ''}`}
        />
        <Stat label="Virements en file" value={String(today.queued)} />
        <Stat label="À corriger" value={String(today.failed)} />
        <Stat label="Soldes négatifs" value={String(today.debtors)} />
      </dl>

      <Card title={`Virements à corriger (${data.actionRequired.length})`}>
        {data.actionRequired.length === 0 ? (
          <p className="text-small text-secondary">Aucun virement à corriger.</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Virements à corriger">
            {data.actionRequired.map((transfer) => (
              <ActionRequiredRow key={transfer.id} transfer={transfer} onChanged={load} />
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="En attente de solde"
        description="Rechargez le solde du réseau chez l’agrégateur, puis relancez : tous ses virements repartent."
      >
        {data.waiting.length === 0 ? (
          <p className="text-small text-secondary">Aucun virement n’attend de solde.</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="En attente de solde">
            {data.waiting.map((group) => (
              <WaitingGroup key={group.network ?? 'none'} group={group} onChanged={load} />
            ))}
          </ul>
        )}
      </Card>

      <Card
        title={`Paiements mis de côté (${pendingAside})`}
        description="Reçus avec un montant ou une devise inattendus : ils ne valident pas la réservation et se rendent en totalité."
      >
        {data.setAsidePayments.length === 0 ? (
          <p className="text-small text-secondary">Aucun paiement mis de côté.</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Paiements mis de côté">
            {data.setAsidePayments.map((payment) => (
              <SetAsideRow key={payment.id} payment={payment} onChanged={load} />
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Soldes négatifs"
        description="Dettes de loueurs après un litige, retenues automatiquement sur leurs prochains versements."
      >
        {data.debts.length === 0 ? (
          <p className="text-small text-secondary">Aucun solde négatif.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Soldes négatifs">
            {data.debts.map((debt) => (
              <li
                key={debt.ownerUserId ?? debt.agencyId ?? debt.name}
                className="flex flex-wrap justify-between gap-2 text-small"
              >
                <span>
                  <span className="font-medium">{debt.name}</span>
                  <span className="text-secondary">
                    {' '}
                    · dette {formatFcfa(debt.debtAmount)}, déjà retenu{' '}
                    {formatFcfa(debt.settledAmount)}
                  </span>
                </span>
                <span className="font-medium text-danger">
                  − {formatFcfa(debt.remainingAmount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
