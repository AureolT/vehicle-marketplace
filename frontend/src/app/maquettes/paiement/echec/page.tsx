import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, bookingSteps, featured as v } from '../../_components/data';
import { PublicFrame } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel, Stepper } from '../../_components/ui';

export const metadata: Metadata = { title: 'Paiement non abouti' };

const causes = [
  'Code secret Mobile Money erroné ou demande refusée sur le téléphone.',
  'Délai de confirmation dépassé (5 minutes).',
  'Plafond de paiement journalier atteint sur votre compte.',
  'Carte refusée par votre banque ou paiement en ligne non activé.',
];

export default function PaymentFailedMockup() {
  const toPay = bookingPrice.total + booking.deposit;
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={2} />
      <section className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-danger-subtle text-danger">
          <Icon name="alert" className="size-8" />
        </span>
        <h1 className="text-h1">Le paiement n’a pas abouti</h1>
        <p className="max-w-md text-body text-secondary">
          MTN Mobile Money a refusé l’opération :{' '}
          <strong className="text-primary">solde insuffisant</strong>.
        </p>
      </section>

      <p className="flex items-start gap-2 rounded-md bg-success-subtle px-4 py-3 text-small text-success">
        <Icon name="check" className="mt-0.5 size-4" />
        Aucun montant n’a été débité de votre compte.
      </p>

      <Panel>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent-subtle">
            <Icon name="clock" />
          </span>
          <div className="flex flex-col gap-1">
            <p className="text-body font-medium">
              Votre {v.make} {v.model} reste réservée jusqu’à ce soir, 23 h 30
            </p>
            <p className="text-small text-secondary">
              Passé ce délai, la réservation expire et les dates sont proposées à d’autres
              locataires.
            </p>
          </div>
        </div>
      </Panel>

      <div className="flex flex-col gap-3">
        <Link href="/maquettes/paiement/attente" className={buttonClasses({ fullWidth: true })}>
          Réessayer ({formatFcfa(toPay)})
        </Link>
        <Link
          href="/maquettes/paiement"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Payer avec un autre moyen
        </Link>
      </div>

      <details className="group rounded-lg border border-default bg-surface p-5">
        <summary className="flex cursor-pointer list-none items-center justify-between text-body font-medium">
          Autres causes fréquentes
          <Icon
            name="chevron"
            className="size-4 rotate-90 transition-transform group-open:-rotate-90"
          />
        </summary>
        <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-small text-secondary">
          {causes.map((cause) => (
            <li key={cause}>{cause}</li>
          ))}
        </ul>
      </details>
    </PublicFrame>
  );
}
