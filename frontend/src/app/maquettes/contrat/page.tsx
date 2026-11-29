import type { Metadata } from 'next';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, featured as v } from '../_components/data';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Badge, Facts, Panel } from '../_components/ui';

export const metadata: Metadata = { title: 'Contrat de location' };

const clauses = [
  {
    title: 'Usage du véhicule',
    text: 'Le locataire conduit lui-même, titulaire d’un permis valide vérifié par Dohoun. Le véhicule reste au Bénin sauf accord écrit du propriétaire.',
  },
  {
    title: 'Kilométrage et carburant',
    text: '200 km inclus par jour, puis 100 FCFA par km. Le véhicule est rendu avec le niveau de carburant constaté au départ.',
  },
  {
    title: 'Caution',
    text: `Caution de ${formatFcfa(booking.deposit)}, restituée après l’état des lieux de retour, sauf dégâts constatés et confirmés par les deux parties ou décidés lors d’un litige.`,
  },
  {
    title: 'Annulation',
    text: 'Gratuite jusqu’à 48 h avant le départ. Ensuite, 50 % du prix de la location est retenu. Le locataire est remboursé intégralement si le propriétaire annule ou ne fournit pas le véhicule.',
  },
  {
    title: 'Sinistre',
    text: 'Tout accident, vol ou panne est signalé sans délai au propriétaire et dans l’application. L’assurance du véhicule s’applique selon ses conditions.',
  },
];

export default function ContractMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="Contrat de location"
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success">Signé par les deux parties</Badge>
        <span className="text-small text-secondary">Version 1 · 30 nov. 2026, 14 h 23</span>
      </div>

      <Panel title="Parties">
        <Facts
          items={[
            { label: 'Propriétaire', value: `${booking.owner} · identité vérifiée` },
            { label: 'Locataire', value: `${booking.renter} · identité et permis vérifiés` },
          ]}
        />
      </Panel>
      <Panel title="Véhicule et période">
        <Facts
          items={[
            { label: 'Véhicule', value: `${v.make} ${v.model} ${v.year}` },
            { label: 'Immatriculation', value: 'RB 4827 BJ' },
            { label: 'Départ', value: booking.start },
            { label: 'Retour', value: booking.end },
            { label: 'Prix de la location', value: formatFcfa(bookingPrice.total) },
            { label: 'Caution', value: formatFcfa(booking.deposit) },
          ]}
        />
      </Panel>
      <Panel title="Conditions">
        <ol className="flex flex-col gap-4">
          {clauses.map(({ title, text }, index) => (
            <li key={title} className="flex flex-col gap-1">
              <h3 className="text-small font-semibold">
                {index + 1}. {title}
              </h3>
              <p className="text-small text-secondary">{text}</p>
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="Signatures">
        <ul className="flex flex-col gap-2 text-small">
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-4 text-success" />
            {booking.owner} — accepté dans l’application le 30 nov. 2026 à 14 h 05
          </li>
          <li className="flex items-center gap-2">
            <Icon name="check" className="size-4 text-success" />
            {booking.renter} — accepté au paiement le 30 nov. 2026 à 14 h 23
          </li>
        </ul>
      </Panel>
      <button type="button" className={buttonClasses({ variant: 'secondary' })}>
        <Icon name="document" />
        Télécharger le PDF
      </button>
    </AccountFrame>
  );
}
