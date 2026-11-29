import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Badge, Panel, Stars } from '../../_components/ui';

export const metadata: Metadata = { title: 'Avis signalés' };

const reports = [
  {
    id: 'AV-1187',
    reason: 'Informations personnelles',
    reporter: 'Koffi Adjovi (propriétaire noté)',
    author: 'Serge T. · locataire',
    rating: 2,
    text: 'Propriétaire injoignable au 01 96 •• •• ••, j’ai attendu 40 minutes devant chez lui à Cadjèhoun.',
    at: 'signalé hier, 18 h 02',
    hint: 'Contient un numéro de téléphone : à masquer en partie ou en entier.',
  },
  {
    id: 'AV-1179',
    reason: 'Propos injurieux',
    reporter: 'Houénou Auto (agence notée)',
    author: 'Marc D. · locataire',
    rating: 1,
    text: 'Agence de voleurs, ne louez jamais chez eux.',
    at: 'signalé le 28 nov.',
    hint: 'Aucun fait précis ; la location a eu lieu sans litige ouvert.',
  },
];

export default function ReportedReviewsMockup() {
  return (
    <AccountFrame space="admin" active="Avis signalés">
      <PageHeading
        title="Avis signalés (2)"
        intro="Un avis n’est masqué que s’il enfreint les règles (insultes, données personnelles, hors sujet), jamais parce qu’il est négatif."
      />
      {reports.map(({ id, reason, reporter, author, rating, text, at, hint }) => (
        <Panel key={id} title={reason} action={<Badge tone="accent">{id}</Badge>}>
          <p className="text-caption text-secondary">
            Signalé par {reporter} · {at}
          </p>
          <blockquote className="flex flex-col gap-2 rounded-md bg-subtle px-4 py-3">
            <Stars value={rating} label="Note" />
            <p className="text-small">{text}</p>
            <footer className="text-caption text-secondary">{author}</footer>
          </blockquote>
          <p className="text-small text-secondary">{hint}</p>
          <SelectField
            label="Décision"
            defaultValue=""
            options={[
              { value: '', label: 'Choisir' },
              { value: 'garder', label: 'Conserver l’avis tel quel' },
              { value: 'masquer-partie', label: 'Masquer le passage concerné' },
              { value: 'masquer', label: 'Masquer l’avis entier' },
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <Button size="sm">Appliquer</Button>
            <Button variant="ghost" size="sm">
              Voir la réservation
            </Button>
          </div>
        </Panel>
      ))}
      <p className="text-center text-caption text-secondary">
        L’auteur et la personne notée sont prévenus de la décision ; elle est inscrite au journal
        d’audit.
      </p>
    </AccountFrame>
  );
}
