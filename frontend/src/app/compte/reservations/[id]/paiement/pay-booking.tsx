'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ContractNotice } from '@/components/bookings/contract';
import { FormAlert } from '@/components/ui/form-alert';
import { PhoneInput } from '@/components/ui/phone-input';
import { api, call } from '@/lib/api/client';
import { apiMessage } from '@/lib/api/errors';
import { formatDeadline, timeLeft } from '@/lib/bookings';
import {
  cardFeeRange,
  type MobileNetwork,
  NETWORKS,
  networkLabels,
  type Payment,
  type PaymentOptions,
} from '@/lib/payments';
import { formatFcfa } from '@/lib/vehicles';

// La page d'attente interroge l'API toutes les 3 secondes ; l'API redemande l'état à l'agrégateur.
export const POLL_MS = 3000;

type Method = MobileNetwork | 'CARD';

function MethodChoice({
  value,
  title,
  detail,
  checked,
  disabled,
  onChange,
}: {
  value: Method;
  title: string;
  detail: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: Method) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-strong bg-surface p-4 has-[:checked]:border-brand has-[:checked]:bg-brand-subtle has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input
        type="radio"
        name="method"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="mt-0.5 size-4 accent-[var(--color-bg-brand)]"
      />
      <span className="flex flex-col">
        <span className="text-body font-medium">{title}</span>
        <span className="text-small text-secondary">{detail}</span>
      </span>
    </label>
  );
}

function Lines({
  lines,
  total,
}: {
  lines: { label: string; amount: number; hint?: string }[];
  total: number;
}) {
  return (
    <dl className="flex flex-col gap-2 text-small">
      {lines.map((line) => (
        <div key={line.label} className="flex justify-between gap-4">
          <dt className="flex flex-col">
            <span className="text-secondary">{line.label}</span>
            {line.hint && <span className="text-caption text-secondary">{line.hint}</span>}
          </dt>
          <dd>{formatFcfa(line.amount)}</dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-default pt-3 text-body font-semibold">
        <dt>À payer</dt>
        <dd>{formatFcfa(total)}</dd>
      </div>
    </dl>
  );
}

function Waiting({ payment, onRetry }: { payment: Payment; onRetry: () => void }) {
  const card = payment.method === 'CARD';
  return (
    <div className="flex flex-col gap-6">
      <section aria-live="polite" className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="size-16 animate-pulse rounded-full bg-accent-subtle motion-reduce:animate-none" />
        <h1 className="text-h1">
          {card ? 'Paiement par carte en cours' : 'Confirmez sur votre téléphone'}
        </h1>
        <p className="max-w-md text-body text-secondary">
          {card ? (
            <>
              Terminez le paiement de{' '}
              <strong className="text-primary">{formatFcfa(payment.amount)}</strong> sur la page
              sécurisée de FeexPay.
            </>
          ) : (
            <>
              Une demande de paiement de{' '}
              <strong className="text-primary">{formatFcfa(payment.amount)}</strong> a été envoyée
              au {payment.phone} ({networkLabels[payment.network!]}).
            </>
          )}
        </p>
      </section>
      {card && payment.paymentUrl ? (
        <a href={payment.paymentUrl} className={buttonClasses({ fullWidth: true })}>
          Continuer vers la page de paiement
        </a>
      ) : (
        <Card title="Que faire ?">
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-body">
            <li>Un message de {networkLabels[payment.network!]} s’affiche sur votre téléphone.</li>
            <li>Vérifiez le montant, puis tapez votre code secret Mobile Money.</li>
            <li>Cette page se met à jour toute seule dès la confirmation.</li>
          </ol>
          <p className="text-small text-secondary">
            Rien reçu ? Vérifiez que le téléphone est allumé et a du réseau. Aucun montant n’est
            débité tant que vous n’avez pas tapé votre code.
          </p>
        </Card>
      )}
      <p className="text-center text-small text-secondary">
        Vous pouvez quitter cette page : vous serez prévenu dès que le paiement est confirmé.{' '}
        <button type="button" onClick={onRetry} className="font-medium text-brand underline">
          Actualiser
        </button>
      </p>
    </div>
  );
}

function Done({ payment, bookingId }: { payment: Payment; bookingId: string }) {
  const refunded = payment.outcome === 'REFUNDED';
  return (
    <div className="flex flex-col items-center gap-4 py-4 text-center">
      <h1 className="text-h1">{refunded ? 'Paiement remboursé' : 'Réservation confirmée'}</h1>
      <p className="max-w-md text-body text-secondary">
        {refunded
          ? `Votre paiement de ${formatFcfa(payment.amount)} est arrivé alors que la réservation n’attendait plus de paiement. Il vous est remboursé en totalité.`
          : `Votre paiement de ${formatFcfa(payment.amount)} est bien reçu. Le propriétaire est prévenu ; la caution vous sera rendue après l’état des lieux de retour.`}
      </p>
      <Link href={`/compte/reservations/${bookingId}`} className={buttonClasses()}>
        Voir ma réservation
      </Link>
    </div>
  );
}

export function PayBooking() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [failed, setFailed] = useState(false);
  const [method, setMethod] = useState<Method>('MTN');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [version, setVersion] = useState(0);
  const attempt = params.get('tentative');

  // Options de paiement, puis la tentative suivie (retour de la page de carte) ou la dernière.
  useEffect(() => {
    const followed = attempt
      ? call(
          api.GET('/api/v1/bookings/mine/{id}/payments/{paymentId}', {
            params: { path: { id, paymentId: attempt } },
          }),
        )
      : Promise.resolve(null);
    void Promise.all([
      call(api.GET('/api/v1/bookings/mine/{id}/payment', { params: { path: { id } } })),
      followed,
    ]).then(([loaded, tracked]) => {
      if (!loaded.ok) {
        setFailed(true);
        return;
      }
      setOptions(loaded.data);
      setPayment(tracked?.ok ? tracked.data : loaded.data.current);
      if (!loaded.data.mobileMoney.available && loaded.data.card.available) setMethod('CARD');
    });
  }, [id, attempt, version]);

  const pending = payment?.status === 'PENDING' ? payment.id : null;
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      void call(
        api.GET('/api/v1/bookings/mine/{id}/payments/{paymentId}', {
          params: { path: { id, paymentId: pending } },
        }),
      ).then((result) => {
        if (result.ok && result.data.status !== 'PENDING') setPayment(result.data);
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, pending]);

  if (failed) {
    return (
      <FormAlert>
        Réservation introuvable. <Link href="/compte/reservations">Mes réservations</Link>
      </FormAlert>
    );
  }
  if (!options) return <p className="text-body text-secondary">Chargement…</p>;

  if (payment?.status === 'PENDING')
    return <Waiting payment={payment} onRetry={() => setVersion((value) => value + 1)} />;
  if (payment?.status === 'SUCCEEDED') return <Done payment={payment} bookingId={id} />;

  const backHref = `/compte/reservations/${id}`;
  if (!options.payable) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h1">Paiement</h1>
        <FormAlert tone="info">
          {options.problem ?? 'Cette réservation n’attend pas de paiement.'}
        </FormAlert>
        <Link href={backHref} className={buttonClasses({ variant: 'secondary' })}>
          Retour à la réservation
        </Link>
      </div>
    );
  }

  const card = method === 'CARD';
  const amounts = card ? options.card : options.mobileMoney;
  const left = options.payBy ? timeLeft(options.payBy) : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const phone = String(new FormData(event.currentTarget).get('phone') ?? '');
    const result = await call(
      api.POST('/api/v1/bookings/mine/{id}/payments', {
        params: { path: { id } },
        body: card
          ? { method: 'CARD' }
          : { method: 'MOBILE_MONEY', network: method as MobileNetwork, phone },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setError(apiMessage(result.error));
      return;
    }
    if (result.data.method === 'CARD' && result.data.paymentUrl) {
      window.location.assign(result.data.paymentUrl);
    }
    setPayment(result.data);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          href={backHref}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour à la réservation
        </Link>
        <h1 className="text-h1">Paiement</h1>
        {options.payBy && (
          <p className="text-body text-secondary">
            Payez avant le {formatDeadline(options.payBy)}
            {left ? ` (${left})` : ''} pour garder le véhicule.
          </p>
        )}
      </div>

      {payment?.status === 'FAILED' && (
        <FormAlert>
          {payment.failure} Vous pouvez réessayer ou choisir un autre moyen de paiement.
        </FormAlert>
      )}
      {payment?.status === 'SET_ASIDE' && <FormAlert>{payment.failure}</FormAlert>}
      {error && <FormAlert>{error}</FormAlert>}

      <Card title="Moyen de paiement">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Moyen de paiement</legend>
          {NETWORKS.map((network) => (
            <MethodChoice
              key={network}
              value={network}
              title={networkLabels[network]}
              detail={
                options.mobileMoney.available
                  ? 'Validez sur votre téléphone'
                  : `Au-delà de ${formatFcfa(options.mobileMoney.maxAmount)} : payez par carte`
              }
              checked={method === network}
              disabled={!options.mobileMoney.available}
              onChange={setMethod}
            />
          ))}
          {options.card.available && (
            <MethodChoice
              value="CARD"
              title="Carte bancaire"
              detail="Visa ou Mastercard, sur la page sécurisée de FeexPay"
              checked={card}
              onChange={setMethod}
            />
          )}
        </fieldset>
        {!card && (
          <PhoneInput
            key={method}
            label="Numéro Mobile Money"
            name="phone"
            required
            defaultValue={options.defaultPhone ?? undefined}
            hint={`Vous recevrez une demande de confirmation ${networkLabels[method]} sur ce numéro.`}
          />
        )}
      </Card>

      <Card title="Récapitulatif">
        <Lines
          lines={[
            { label: 'Prix de la location', amount: options.rentalAmount },
            {
              label: 'Caution',
              hint: 'Rendue après l’état des lieux de retour',
              amount: options.depositAmount,
            },
            ...(!card && options.mobileMoney.feeAmount > 0
              ? [{ label: 'Frais Mobile Money', amount: options.mobileMoney.feeAmount }]
              : []),
          ]}
          total={amounts.amount}
        />
        {card && (
          <p className="text-small text-secondary">
            FeexPay ajoute ses frais de carte ({cardFeeRange(options.card.feeRateBps)} selon la
            carte) sur sa page de paiement, avant que vous validiez.
          </p>
        )}
      </Card>

      <p className="rounded-md bg-subtle px-4 py-3 text-small text-secondary">
        Votre argent est conservé par Dohoun et n’est versé au propriétaire qu’au départ de la
        location, une fois l’état des lieux signé par vous deux. Si le propriétaire annule, vous
        êtes remboursé en totalité.
      </p>

      <ContractNotice bookingId={id} audience="renter">
        En payant, vous acceptez le contrat de location.
      </ContractNotice>

      <Button type="submit" fullWidth loading={busy}>
        {busy
          ? 'Envoi…'
          : card
            ? `Payer ${formatFcfa(amounts.amount)} par carte`
            : `Payer ${formatFcfa(amounts.amount)}`}
      </Button>
    </form>
  );
}
