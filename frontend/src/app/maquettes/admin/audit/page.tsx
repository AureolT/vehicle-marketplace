import type { Metadata } from 'next';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Badge, type Tone } from '../../_components/ui';

export const metadata: Metadata = { title: 'Journal d’audit' };

const entries: {
  at: string;
  actor: string;
  action: string;
  target: string;
  tone: Tone;
  kind: string;
}[] = [
  {
    at: '30/11 11 h 42',
    actor: 'Opératrice A. Dossou',
    action: 'a validé la pièce d’identité',
    target: 'Rodrigue Agossou',
    tone: 'success',
    kind: 'Vérification',
  },
  {
    at: '30/11 11 h 30',
    actor: 'Système',
    action: 'a versé 270 000 FCFA',
    target: 'Houénou Auto · DOH-7KQ2-A1',
    tone: 'brand',
    kind: 'Versement',
  },
  {
    at: '30/11 10 h 58',
    actor: 'Brice Z.',
    action: 'a modifié le prix (38 000 → 40 000 FCFA)',
    target: 'Toyota RAV4',
    tone: 'neutral',
    kind: 'Véhicule',
  },
  {
    at: '30/11 10 h 15',
    actor: 'Mme Houénou',
    action: 'a changé le compte de versement (code SMS confirmé)',
    target: 'Houénou Auto',
    tone: 'accent',
    kind: 'Sécurité',
  },
  {
    at: '30/11 9 h 02',
    actor: 'Système',
    action: 'a suspendu l’annonce (assurance expirée)',
    target: 'Hyundai Accent',
    tone: 'danger',
    kind: 'Véhicule',
  },
  {
    at: '29/11 18 h 20',
    actor: 'Koffi Adjovi',
    action: 'a reçu le rôle Propriétaire',
    target: 'Koffi Adjovi',
    tone: 'neutral',
    kind: 'Rôle',
  },
];

export default function AuditMockup() {
  return (
    <AccountFrame space="admin" active="Journal d’audit">
      <PageHeading
        title="Journal d’audit"
        intro="Toutes les actions sensibles, horodatées. Le journal ne peut être ni modifié ni supprimé."
      />
      <form className="grid gap-3 sm:grid-cols-3">
        <TextField label="Rechercher" placeholder="Nom, référence…" />
        <SelectField
          label="Type"
          defaultValue=""
          options={[
            { value: '', label: 'Tous' },
            ...['Vérification', 'Versement', 'Véhicule', 'Sécurité', 'Rôle'].map((kind) => ({
              value: kind,
              label: kind,
            })),
          ]}
        />
        <TextField label="Date" type="date" defaultValue="2026-11-30" />
      </form>
      <ul className="flex flex-col rounded-lg border border-default bg-surface">
        {entries.map(({ at, actor, action, target, tone, kind }) => (
          <li
            key={at}
            className="flex flex-col gap-1 border-t border-default p-4 first:border-t-0 sm:flex-row sm:items-center sm:gap-4"
          >
            <span className="w-28 shrink-0 text-caption text-secondary">{at}</span>
            <span className="flex-1 text-small">
              <span className="font-medium">{actor}</span> {action} ·{' '}
              <span className="text-secondary">{target}</span>
            </span>
            <Badge tone={tone}>{kind}</Badge>
          </li>
        ))}
      </ul>
    </AccountFrame>
  );
}
