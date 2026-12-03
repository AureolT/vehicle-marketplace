'use client';

import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { formatDateTime } from '@/lib/labels';
import {
  type MobileNetwork,
  NETWORKS,
  networkLabels,
  type Refund,
  refundNeedsNetwork,
  refundReasonLabels,
  refundStatusLabels,
} from '@/lib/payments';
import { formatFcfa } from '@/lib/vehicles';

// Remboursements d'une réservation, et choix du réseau quand il le faut (paiement par carte, ou
// virement refusé par l'opérateur).
export function RefundsCard({ bookingId }: { bookingId: string }) {
  const { user } = useCurrentUser();
  const [refunds, setRefunds] = useState<Refund[] | null>(null);
  const [network, setNetwork] = useState<MobileNetwork>('MTN');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void call(
      api.GET('/api/v1/bookings/mine/{id}/refunds', { params: { path: { id: bookingId } } }),
    ).then((result) => {
      if (result.ok) setRefunds(result.data);
    });
  }, [bookingId]);

  if (!refunds || refunds.length === 0) return null;
  const blocked = refunds.filter(refundNeedsNetwork);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await call(
      api.POST('/api/v1/bookings/mine/{id}/refunds/network', {
        params: { path: { id: bookingId } },
        body: { network },
      }),
    );
    setBusy(false);
    if (result.ok) {
      setRefunds(result.data);
      setDone(true);
    } else setError(apiMessage(result.error));
  }

  return (
    <Card title="Remboursement">
      <ul className="flex flex-col gap-3">
        {refunds.map((refund) => (
          <li key={refund.id} className="flex flex-col gap-0.5 text-small">
            <span className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">
                {refundReasonLabels[refund.reason]} · {formatFcfa(refund.amount)}
              </span>
              <span>{refundStatusLabels[refund.status]}</span>
            </span>
            <span className="text-secondary">
              {refund.network
                ? `Vers ${networkLabels[refund.network]} ${refund.phone ?? ''}`
                : 'Réseau à choisir'}
              {refund.completedAt ? ` · le ${formatDateTime(refund.completedAt)}` : ''}
            </span>
            {refund.failure && <span className="text-danger">{refund.failure}</span>}
          </li>
        ))}
      </ul>
      {done && (
        <FormAlert tone="success">
          C’est noté : le remboursement repart vers votre numéro. Vous serez prévenu à sa réception.
        </FormAlert>
      )}
      {blocked.length > 0 &&
        (user.phoneVerified && user.phone ? (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <p className="text-small">
              Le remboursement part vers votre numéro vérifié <strong>{user.phone}</strong>.
              Choisissez son réseau :
            </p>
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Réseau Mobile Money</legend>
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
            {error && <FormAlert>{error}</FormAlert>}
            <Button type="submit" loading={busy}>
              Recevoir mon remboursement
            </Button>
          </form>
        ) : (
          <FormAlert tone="info">
            Vérifiez votre numéro de téléphone pour recevoir le remboursement :{' '}
            <Link href="/compte/profil">mon profil</Link>.
          </FormAlert>
        ))}
    </Card>
  );
}
