import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { formatFcfa } from '@/lib/vehicles';
import { booking } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Badge, Choice, Facts, Panel, PhotoPlaceholder, Timeline } from '../../_components/ui';

export const metadata: Metadata = { title: 'Litiges' };

const open = [
  {
    id: 'LIT-0042',
    title: 'Désaccord sur la caution · Corolla',
    due: 'Décision due le 22 déc.',
    active: true,
  },
  {
    id: 'LIT-0041',
    title: 'Véhicule non fourni · Hiace',
    due: 'Décision due aujourd’hui',
    active: false,
  },
  {
    id: 'LIT-0040',
    title: 'Panne pendant la location · Accent',
    due: 'Attente du propriétaire',
    active: false,
  },
];

export default function AdminDisputesMockup() {
  return (
    <AccountFrame space="admin" active="Litiges">
      <PageHeading title="Litiges" />
      <ul className="flex gap-2 overflow-x-auto">
        {open.map(({ id, title, due, active }) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={active}
              className={
                active
                  ? 'flex w-56 flex-col items-start rounded-md border border-brand bg-brand-subtle p-3 text-left'
                  : 'flex w-56 flex-col items-start rounded-md border border-default bg-surface p-3 text-left hover:bg-subtle'
              }
            >
              <span className="text-caption text-secondary">{id}</span>
              <span className="text-small font-medium">{title}</span>
              <span className="text-caption text-secondary">{due}</span>
            </button>
          </li>
        ))}
      </ul>

      <Panel
        title="LIT-0042 · Désaccord sur la caution"
        action={<Badge tone="info">En analyse</Badge>}
      >
        <Facts
          items={[
            { label: 'Réservation', value: `${booking.reference} · Toyota Corolla` },
            { label: 'Ouvert par', value: `${booking.renter} (locataire)` },
            { label: 'Autre partie', value: `${booking.owner} (propriétaire)` },
            { label: 'Montant contesté', value: `${formatFcfa(40_000)} sur la caution` },
          ]}
        />
      </Panel>

      <Panel title="Comparer départ et retour">
        <div className="grid grid-cols-2 gap-3">
          {['Départ · 12/12 9 h 04', 'Retour · 19/12 9 h 12'].map((label, index) => (
            <figure key={label} className="flex flex-col gap-1">
              <PhotoPlaceholder label={`Pare-chocs arrière, ${label}`} tone={index + 1} />
              <figcaption className="text-caption text-secondary">
                Pare-chocs arrière · {label}
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="text-small text-secondary">
          La rayure du pare-chocs figure au départ. Une seconde rayure (portière arrière droite)
          n’apparaît qu’au retour.
        </p>
      </Panel>

      <Panel title="Historique (journal d’audit)">
        <Timeline
          steps={[
            {
              title: 'État des lieux de départ signé par les deux parties',
              detail: '12/12 9 h 20',
              state: 'done',
            },
            {
              title: 'État des lieux de retour signé par le propriétaire seul',
              detail: '19/12 9 h 30',
              state: 'done',
            },
            {
              title: 'Retenue de 40 000 FCFA demandée par le propriétaire',
              detail: '19/12 9 h 31',
              state: 'done',
            },
            { title: 'Contestation du locataire', detail: '20/12 10 h 12', state: 'current' },
          ]}
        />
      </Panel>

      <Panel title="Décision">
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Décision</legend>
          <Choice name="decision" value="liberer" title="Libérer toute la caution" />
          <Choice
            name="decision"
            value="partiel"
            title="Retenir une partie de la caution"
            detail="Seuls les dégâts absents de l’état des lieux de départ"
            defaultChecked
          />
          <Choice name="decision" value="total" title="Retenir le montant demandé" />
        </fieldset>
        <TextField label="Montant retenu (FCFA)" inputMode="numeric" defaultValue="25 000" />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="motif" className="text-small font-medium">
            Motif communiqué aux deux parties
          </label>
          <textarea
            id="motif"
            rows={3}
            defaultValue="La rayure du pare-chocs était déjà présente au départ. La rayure de la portière arrière droite est retenue (devis de 25 000 FCFA)."
            className="rounded-md border border-strong bg-surface px-4 py-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
          />
        </div>
        <Button>Enregistrer la décision</Button>
        <p className="text-caption text-secondary">
          La décision est notifiée aux deux parties et inscrite au journal d’audit.
        </p>
      </Panel>
    </AccountFrame>
  );
}
