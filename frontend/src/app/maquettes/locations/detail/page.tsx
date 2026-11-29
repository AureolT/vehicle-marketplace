import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, featured as v } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import {
  Avatar,
  Badge,
  Facts,
  Panel,
  PhotoPlaceholder,
  PriceLines,
  Timeline,
} from '../../_components/ui';

export const metadata: Metadata = { title: 'Détail de la réservation' };

export default function BookingDetailMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title={`${v.make} ${v.model}`}
        back={{ href: '/maquettes/locations', label: 'Mes réservations' }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success">Confirmée</Badge>
        <span className="text-small text-secondary">Réf. {booking.reference}</span>
      </div>

      <Panel>
        <div className="flex gap-4">
          <PhotoPlaceholder label={`${v.make} ${v.model}`} className="w-28 shrink-0" />
          <Facts
            items={[
              { label: 'Départ', value: booking.start },
              { label: 'Retour', value: booking.end },
            ]}
          />
        </div>
        <p className="flex items-start gap-2 text-small">
          <Icon name="pin" className="size-4 text-brand" />
          {booking.pickup}
        </p>
      </Panel>

      <Panel title="Suivi">
        <Timeline
          steps={[
            { title: 'Demande acceptée', detail: '30 nov., 14 h 05', state: 'done' },
            {
              title: 'Paiement reçu',
              detail: '30 nov., 14 h 22 · MTN Mobile Money',
              state: 'done',
            },
            { title: 'Contrat signé', detail: '30 nov., 14 h 23', state: 'done' },
            {
              title: 'État des lieux de départ',
              detail: '12 déc. · à signer avec le propriétaire',
              state: 'current',
            },
            { title: 'Retour et état des lieux de retour', detail: '19 déc.', state: 'todo' },
            { title: 'Avis', state: 'todo' },
          ]}
        />
        <Link href="/maquettes/etat-des-lieux" className={buttonClasses({ variant: 'secondary' })}>
          Ouvrir l’état des lieux
        </Link>
      </Panel>

      <Panel title="Propriétaire">
        <div className="flex items-center gap-3">
          <Avatar name={booking.owner} />
          <span className="flex flex-1 flex-col">
            <span className="text-body font-medium">{booking.owner}</span>
            <span className="text-small text-secondary">+229 01 96 00 00 00</span>
          </span>
          <a
            href="tel:+2290196000000"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            <Icon name="phone" className="size-4" />
            Appeler
          </a>
        </div>
      </Panel>

      <Panel title="Paiement">
        <PriceLines
          lines={[
            { label: 'Prix de la location', amount: bookingPrice.total },
            { label: 'Caution (restituée après le retour)', amount: booking.deposit },
          ]}
          total={bookingPrice.total + booking.deposit}
          totalLabel="Payé"
        />
        <div className="flex flex-wrap gap-4 text-small">
          <Link href="/maquettes/contrat" className="font-medium text-brand">
            Contrat (PDF)
          </Link>
          <span className="font-medium text-brand">Reçu (PDF)</span>
        </div>
      </Panel>

      <Panel title="Besoin de changer vos plans ?">
        <p className="text-small text-secondary">
          Annulation gratuite jusqu’au 10 déc. à 9 h : remboursement de{' '}
          {formatFcfa(bookingPrice.total + booking.deposit)}. Ensuite, 50 % du prix de la location
          est retenu.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/maquettes/locations/annulation"
            className={buttonClasses({ variant: 'secondary', size: 'sm' })}
          >
            Annuler la réservation
          </Link>
          <Link
            href="/maquettes/litige/nouveau"
            className={buttonClasses({ variant: 'ghost', size: 'sm' })}
          >
            Signaler un problème
          </Link>
        </div>
      </Panel>
    </AccountFrame>
  );
}
