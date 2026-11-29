import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { booking, featured as v } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Choice, Panel } from '../../_components/ui';

export const metadata: Metadata = { title: 'Signaler un problème' };

const reasons = [
  { value: 'non-fourni', title: 'Véhicule non fourni ou très en retard' },
  { value: 'different', title: 'Véhicule différent de l’annonce' },
  { value: 'panne', title: 'Panne ou problème pendant la location' },
  { value: 'caution', title: 'Désaccord sur la caution ou des dégâts' },
  { value: 'autre', title: 'Autre problème' },
];

export default function NewDisputeMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="Signaler un problème"
        intro={`${v.make} ${v.model} · réservation ${booking.reference}`}
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <p className="flex items-start gap-2 rounded-md bg-danger-subtle px-4 py-3 text-small text-danger">
        <Icon name="alert" className="mt-0.5 size-4" />
        En cas d’accident ou de danger, appelez d’abord les secours (117 police, 118 pompiers).
      </p>
      <Panel title="Que s’est-il passé ?">
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Motif</legend>
          {reasons.map((reason) => (
            <Choice
              key={reason.value}
              name="motif"
              defaultChecked={reason.value === 'caution'}
              {...reason}
            />
          ))}
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="description" className="text-small font-medium">
            Décrivez la situation
          </label>
          <textarea
            id="description"
            rows={4}
            defaultValue="Le propriétaire retient 40 000 FCFA pour une rayure qui figurait déjà sur l’état des lieux de départ."
            className="rounded-md border border-strong bg-surface px-4 py-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
          />
        </div>
      </Panel>
      <Panel title="Pièces jointes">
        <p className="text-small text-secondary">
          Les états des lieux, le contrat et l’historique de la réservation sont joints
          automatiquement.
        </p>
        <button
          type="button"
          className="flex flex-col items-center gap-2 rounded-md border-2 border-dashed border-strong p-6 text-small text-secondary hover:bg-subtle"
        >
          <Icon name="camera" className="size-6" />
          Ajouter des photos (facultatif)
        </button>
      </Panel>
      <p className="text-small text-secondary">
        Une opératrice Dohoun étudie le dossier sous 48 h. Le montant contesté reste bloqué jusqu’à
        la décision.
      </p>
      <Link href="/maquettes/litige" className={buttonClasses({ fullWidth: true })}>
        Envoyer le signalement
      </Link>
    </AccountFrame>
  );
}
