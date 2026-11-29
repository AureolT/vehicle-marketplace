import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, bookingSteps, featured as v } from '../../_components/data';
import { PublicFrame } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Facts, Panel, Stepper } from '../../_components/ui';

export const metadata: Metadata = { title: 'Réservation confirmée' };

export default function ConfirmedMockup() {
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={3} />
      <section className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-subtle text-success">
          <Icon name="check" className="size-7" />
        </span>
        <h1 className="text-h1">Réservation confirmée</h1>
        <p className="max-w-md text-body text-secondary">
          Paiement de {formatFcfa(bookingPrice.total + booking.deposit)} reçu. Le reçu et le contrat
          vous ont été envoyés par e-mail.
        </p>
      </section>
      <Panel title={`${v.make} ${v.model} · ${booking.reference}`}>
        <Facts
          items={[
            { label: 'Départ', value: booking.start },
            { label: 'Retour', value: booking.end },
            { label: 'Lieu de remise', value: booking.pickup },
            { label: 'Contact', value: `${booking.owner} · visible dans la réservation` },
          ]}
        />
      </Panel>
      <Panel title="Le jour du départ">
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-small">
          <li>Présentez votre pièce d’identité et votre permis au propriétaire.</li>
          <li>Faites le tour du véhicule ensemble : il prend les photos dans l’application.</li>
          <li>Vérifiez puis signez l’état des lieux depuis votre téléphone.</li>
        </ol>
      </Panel>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/maquettes/locations/detail" className={buttonClasses({ fullWidth: true })}>
          Voir ma réservation
        </Link>
        <Link
          href="/maquettes/contrat"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Lire le contrat
        </Link>
      </div>
    </PublicFrame>
  );
}
