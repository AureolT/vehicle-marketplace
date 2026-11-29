import type { Metadata } from 'next';
import { buttonClasses } from '@/components/ui/button';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Badge, Facts, Panel, type Tone } from '../../_components/ui';

export const metadata: Metadata = { title: 'Mes missions' };

const missions: {
  when: string;
  vehicle: string;
  client: string;
  route: string;
  status: string;
  tone: Tone;
}[] = [
  {
    when: 'Jeu. 3 déc., 7 h → dim. 6 déc., 19 h',
    vehicle: 'Toyota Land Cruiser Prado · RB 1290 BK',
    client: 'Serge T. · +229 01 95 •• •• 12',
    route: 'Hôtel du Lac, Cotonou → Grand-Popo → Ouidah',
    status: 'Demain',
    tone: 'accent',
  },
  {
    when: 'Dim. 20 déc., 8 h → mar. 22 déc., 18 h',
    vehicle: 'Toyota Land Cruiser Prado · RB 1290 BK',
    client: 'Fatou S.',
    route: 'Aéroport de Cotonou → Parakou',
    status: 'Confirmée',
    tone: 'success',
  },
];

export default function DriverMockup() {
  return (
    <AccountFrame space="driver" active="Mes missions">
      <PageHeading
        title="Mes missions"
        intro="Vous ne voyez que les locations qui vous sont confiées par Houénou Auto."
      />
      {missions.map(({ when, vehicle, client, route, status, tone }) => (
        <Panel key={when} title={when} action={<Badge tone={tone}>{status}</Badge>}>
          <Facts
            items={[
              { label: 'Véhicule', value: vehicle },
              { label: 'Client', value: client },
              { label: 'Trajet prévu', value: route },
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <a
              href="tel:+2290195000012"
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <Icon name="phone" className="size-4" />
              Appeler le client
            </a>
            <span className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
              <Icon name="pin" className="size-4" />
              Itinéraire
            </span>
          </div>
        </Panel>
      ))}
    </AccountFrame>
  );
}
