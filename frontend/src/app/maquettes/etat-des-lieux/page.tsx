import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { booking, featured as v, inspectionPhotos } from '../_components/data';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Badge, Facts, Panel, PhotoPlaceholder, TrustNote } from '../_components/ui';

export const metadata: Metadata = { title: 'État des lieux de départ' };

export default function InspectionSignMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="État des lieux de départ"
        intro={`${v.make} ${v.model} · ${booking.start}`}
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="success">Signé par {booking.owner}</Badge>
        <Badge tone="accent">En attente de votre signature</Badge>
      </div>

      <Panel title="Relevés">
        <Facts
          items={[
            { label: 'Kilométrage', value: '84 312 km' },
            { label: 'Carburant', value: '3/4 du réservoir' },
            { label: 'Propreté', value: 'Propre' },
            { label: 'Équipements', value: 'Roue de secours, cric, triangle, gilet' },
          ]}
        />
      </Panel>

      <Panel title="Photos (8)">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {inspectionPhotos.map((label, index) => (
            <li key={label} className="flex flex-col gap-1">
              <PhotoPlaceholder label={label} tone={index} />
              <span className="text-caption font-medium">{label}</span>
              <span className="text-caption text-secondary">12/12/2026 · 9 h 0{index}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Dégâts déjà présents (1)">
        <div className="flex gap-3">
          <PhotoPlaceholder label="Rayure pare-chocs arrière" tone={1} className="w-24 shrink-0" />
          <p className="text-small">
            Rayure de 10 cm sur le pare-chocs arrière, côté droit.
            <span className="block text-caption text-secondary">
              Photo prise le 12/12/2026 à 9 h 04
            </span>
          </p>
        </div>
      </Panel>

      <TrustNote>
        En signant, vous confirmez que les photos et relevés correspondent au véhicule remis. Ils
        serviront de référence au retour. Votre signature déclenche le versement au propriétaire.
      </TrustNote>

      <div className="flex flex-col gap-3">
        <Link href="/maquettes/locations/detail" className={buttonClasses({ fullWidth: true })}>
          Je confirme et je signe
        </Link>
        <button type="button" className={buttonClasses({ variant: 'secondary', fullWidth: true })}>
          Signaler une différence
        </button>
        <p className="text-center text-caption text-secondary">
          Pas de connexion ? Le propriétaire peut vous envoyer un code de confirmation par SMS.
        </p>
      </div>
    </AccountFrame>
  );
}
