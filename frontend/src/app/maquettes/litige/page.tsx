import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { booking, featured as v } from '../_components/data';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Avatar, Badge, Panel, Timeline } from '../_components/ui';

export const metadata: Metadata = { title: 'Suivi du litige' };

const messages = [
  {
    author: booking.renter,
    at: '20 déc., 10 h 12',
    text: 'La rayure retenue figurait déjà sur l’état des lieux de départ (photo « pare-chocs arrière »).',
  },
  {
    author: booking.owner,
    at: '20 déc., 15 h 40',
    text: 'Il y a une deuxième rayure plus longue, sur la portière arrière droite.',
  },
  {
    author: 'Dohoun · Opératrice',
    at: '21 déc., 9 h 05',
    text: 'Merci à vous deux. Je compare les photos de départ et de retour. Décision au plus tard le 22 décembre.',
  },
];

export default function DisputeMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="Litige LIT-0042"
        intro={`Désaccord sur la caution · ${v.make} ${v.model}`}
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <div className="flex flex-wrap gap-2">
        <Badge tone="info">En cours d’analyse</Badge>
        <Badge>Montant contesté : 40 000 FCFA</Badge>
      </div>
      <Panel title="Avancement">
        <Timeline
          steps={[
            { title: 'Signalement reçu', detail: '20 déc., 10 h 12', state: 'done' },
            { title: 'Réponse du propriétaire', detail: '20 déc., 15 h 40', state: 'done' },
            { title: 'Analyse par Dohoun', detail: 'Décision avant le 22 déc.', state: 'current' },
            { title: 'Décision et remboursement éventuel', state: 'todo' },
          ]}
        />
      </Panel>
      <Panel title="Échanges">
        <ul className="flex flex-col gap-4">
          {messages.map(({ author, at, text }) => (
            <li key={at} className="flex gap-3">
              <Avatar name={author} size="sm" />
              <div className="flex flex-col gap-1 rounded-md bg-subtle px-4 py-3">
                <span className="text-caption text-secondary">
                  <span className="font-medium text-primary">{author}</span> · {at}
                </span>
                <p className="text-small">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <label htmlFor="reponse" className="text-small font-medium">
            Ajouter un message
          </label>
          <textarea
            id="reponse"
            rows={2}
            className="rounded-md border border-strong bg-surface px-4 py-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
          />
          <Button variant="secondary" className="self-end">
            Envoyer
          </Button>
        </div>
      </Panel>
    </AccountFrame>
  );
}
