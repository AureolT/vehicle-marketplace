import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { formatFcfa } from '@/lib/vehicles';
import { vehicles } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Avatar, Badge, Facts, Panel, PriceLines } from '../../_components/ui';

export const metadata: Metadata = { title: 'Demande de réservation' };

const rav4 = vehicles[1]!;
const total = 7 * rav4.dailyPrice - 28_000;
const commission = Math.round(total * 0.1);

export default function RequestDetailMockup() {
  return (
    <AccountFrame space="agency" active="Demandes">
      <PageHeading
        title="Demande de Rodrigue Agossou"
        back={{ href: '/maquettes/espace/demandes', label: 'Toutes les demandes' }}
      />
      <p className="flex items-center gap-2 rounded-md bg-accent-subtle px-4 py-3 text-small">
        <Icon name="clock" className="size-4" />
        Répondez avant <strong>aujourd’hui 14 h 30</strong> : sans réponse, la demande expire.
      </p>

      <Panel title="Locataire">
        <div className="flex items-center gap-3">
          <Avatar name="Rodrigue Agossou" size="lg" />
          <div className="flex flex-col gap-1">
            <span className="text-body font-semibold">Rodrigue Agossou</span>
            <span className="flex flex-wrap gap-1.5">
              <Badge tone="success">Identité vérifiée</Badge>
              <Badge tone="success">Permis vérifié</Badge>
              <Badge tone="success">Téléphone vérifié</Badge>
            </span>
            <span className="text-small text-secondary">
              3 locations · note 4,9 · membre depuis août 2026
            </span>
          </div>
        </div>
        <blockquote className="rounded-md bg-subtle px-4 py-3 text-small">
          « Bonjour, je viens pour un mariage à Ouidah le 13. Je récupère le véhicule moi-même. »
        </blockquote>
      </Panel>

      <Panel title="Réservation">
        <Facts
          items={[
            { label: 'Véhicule', value: `${rav4.make} ${rav4.model} ${rav4.year}` },
            { label: 'Conduite', value: 'Le locataire conduit' },
            { label: 'Départ', value: 'sam. 12 déc. 2026, 9 h' },
            { label: 'Retour', value: 'sam. 19 déc. 2026, 9 h' },
          ]}
        />
        <p className="flex items-center gap-2 text-small text-success">
          <Icon name="check" className="size-4" />
          Le véhicule est libre sur toute la période.
        </p>
      </Panel>

      <Panel title="Ce que vous recevrez">
        <PriceLines
          lines={[
            { label: `${formatFcfa(rav4.dailyPrice)} × 7 jours`, amount: 7 * rav4.dailyPrice },
            { label: 'Réduction semaine (10 %)', amount: -28_000 },
            { label: 'Commission Dohoun (10 %)', amount: -commission, tone: 'neutral' },
          ]}
          total={total - commission}
          totalLabel="Versement au départ"
        />
        <p className="text-caption text-secondary">
          Versé automatiquement sur le compte de l’agence dès que l’état des lieux de départ est
          signé par vous et par le locataire. La caution n’est pas incluse.
        </p>
      </Panel>

      <Panel title="Votre réponse">
        <SelectField
          label="Motif en cas de refus"
          defaultValue=""
          options={[
            { value: '', label: 'Choisir un motif' },
            { value: 'indisponible', label: 'Véhicule indisponible' },
            { value: 'profil', label: 'Profil du locataire non adapté' },
            { value: 'autre', label: 'Autre motif' },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button fullWidth>Accepter la demande</Button>
          <Button variant="secondary" fullWidth>
            Refuser
          </Button>
        </div>
      </Panel>
    </AccountFrame>
  );
}
