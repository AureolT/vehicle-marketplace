import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, bookingSteps } from '../../_components/data';
import { PublicFrame } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel, Stepper } from '../../_components/ui';

export const metadata: Metadata = { title: 'Paiement en attente' };

const steps = [
  'Un message MTN Mobile Money s’affiche sur le 01 97 •• •• 00.',
  'Vérifiez le montant, puis tapez votre code secret Mobile Money.',
  'Cette page se met à jour toute seule dès la confirmation.',
];

export default function PaymentPendingMockup() {
  const toPay = bookingPrice.total + booking.deposit;
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={2} />
      <section aria-live="polite" className="flex flex-col items-center gap-4 py-4 text-center">
        <span className="relative flex size-20 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-accent-subtle motion-reduce:animate-none" />
          <span className="relative flex size-20 items-center justify-center rounded-full bg-accent-subtle text-primary">
            <Icon name="phone" className="size-9" />
          </span>
        </span>
        <h1 className="text-h1">Confirmez sur votre téléphone</h1>
        <p className="max-w-md text-body text-secondary">
          Nous avons envoyé une demande de paiement de{' '}
          <strong className="text-primary">{formatFcfa(toPay)}</strong> à votre compte MTN Mobile
          Money.
        </p>
        <p className="flex items-center gap-2 rounded-full bg-subtle px-4 py-1.5 text-small">
          <Icon name="clock" className="size-4" />
          La demande expire dans <strong>4 min 32 s</strong>
        </p>
      </section>

      <Panel>
        <ol className="flex flex-col gap-4">
          {steps.map((step, index) => (
            <li key={step} className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-small font-semibold text-on-brand">
                {index + 1}
              </span>
              <span className="pt-0.5 text-body">{step}</span>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="Rien reçu ?">
        <p className="text-small text-secondary">
          Vérifiez que votre téléphone est allumé, a du réseau et que le numéro est le bon. Vous
          pouvez renvoyer la demande ou choisir un autre moyen de paiement : aucun montant n’est
          débité tant que vous n’avez pas tapé votre code.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            className={buttonClasses({ variant: 'secondary', fullWidth: true })}
          >
            Renvoyer la demande
          </button>
          <Link
            href="/maquettes/paiement"
            className={buttonClasses({ variant: 'ghost', fullWidth: true })}
          >
            Changer de moyen de paiement
          </Link>
        </div>
      </Panel>

      <p className="text-center text-small text-secondary">
        Vous pouvez quitter cette page : vous recevrez une notification dès que le paiement est
        confirmé. Votre réservation reste bloquée jusqu’à ce soir, 23 h 30.
      </p>
      <p className="rounded-md border border-dashed border-strong px-4 py-2 text-center text-caption text-secondary">
        Maquette, simuler la suite :{' '}
        <Link href="/maquettes/paiement/confirme" className="text-brand underline">
          paiement confirmé
        </Link>{' '}
        ·{' '}
        <Link href="/maquettes/paiement/echec" className="text-brand underline">
          paiement échoué
        </Link>
      </p>
    </PublicFrame>
  );
}
