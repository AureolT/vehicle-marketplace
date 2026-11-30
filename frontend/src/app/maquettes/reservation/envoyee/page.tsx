import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { booking, bookingSteps, featured as v } from '../../_components/data';
import { PublicFrame } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel, Stepper, Timeline } from '../../_components/ui';

export const metadata: Metadata = { title: 'Demande envoyée' };

export default function RequestSentMockup() {
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={1} />
      <section className="flex flex-col items-center gap-3 py-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-accent-subtle text-primary">
          <Icon name="clock" className="size-7" />
        </span>
        <h1 className="text-h1">Demande envoyée à {v.owner}</h1>
        <p className="max-w-md text-body text-secondary">
          Il a jusqu’à demain, 11 h 30, pour répondre. Vous recevrez une notification et un e-mail
          dès sa réponse.
        </p>
      </section>
      <Panel title="La suite">
        <Timeline
          steps={[
            { title: 'Demande envoyée', detail: 'Aujourd’hui, 11 h 30', state: 'done' },
            { title: 'Réponse du propriétaire', detail: 'Sous 24 h', state: 'current' },
            {
              title: 'Paiement',
              detail: 'Mobile Money ou carte, dans les 12 h suivant l’accord',
              state: 'todo',
            },
            { title: 'Contrat et état des lieux', detail: booking.start, state: 'todo' },
          ]}
        />
      </Panel>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/maquettes/locations/detail" className={buttonClasses({ fullWidth: true })}>
          Suivre ma réservation
        </Link>
        <Link
          href="/recherche?ville=cotonou"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Continuer à chercher
        </Link>
      </div>
    </PublicFrame>
  );
}
