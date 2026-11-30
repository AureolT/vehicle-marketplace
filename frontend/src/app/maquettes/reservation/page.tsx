import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, bookingSteps, featured as v } from '../_components/data';
import { PageHeading, PublicFrame } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Badge, Facts, Panel, PhotoPlaceholder, PriceLines, Stepper } from '../_components/ui';

export const metadata: Metadata = { title: 'Demande de réservation' };

function Requirement({
  title,
  detail,
  done,
  action,
}: {
  title: string;
  detail: string;
  done: boolean;
  action?: string;
}) {
  return (
    <li className="flex items-start gap-3 border-t border-default pt-3 first:border-t-0 first:pt-0">
      <span
        className={
          done
            ? 'flex size-6 items-center justify-center rounded-full bg-success-subtle text-success'
            : 'flex size-6 items-center justify-center rounded-full bg-accent-subtle text-primary'
        }
      >
        <Icon name={done ? 'check' : 'alert'} className="size-3.5" />
      </span>
      <span className="flex flex-1 flex-col">
        <span className="text-small font-medium">{title}</span>
        <span className="text-caption text-secondary">{detail}</span>
      </span>
      {done ? (
        <Badge tone="success">Fait</Badge>
      ) : (
        <Link href="/compte/verification" className="text-small font-medium text-brand">
          {action}
        </Link>
      )}
    </li>
  );
}

export default function BookingRequestMockup() {
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={0} />
      <PageHeading
        title="Demande de réservation"
        back={{ href: '/recherche?ville=cotonou', label: 'Retour à la recherche' }}
      />

      <Panel>
        <div className="flex gap-4">
          <PhotoPlaceholder label={`${v.make} ${v.model}`} className="w-28 shrink-0" />
          <div className="flex flex-col gap-1">
            <p className="text-body font-semibold">
              {v.make} {v.model} {v.year}
            </p>
            <p className="text-small text-secondary">Proposé par {v.owner}</p>
            <Badge>Je conduis</Badge>
          </div>
        </div>
        <Facts
          items={[
            { label: 'Départ', value: booking.start },
            { label: 'Retour', value: booking.end },
            { label: 'Lieu de remise', value: booking.pickup },
            { label: 'Durée', value: `${booking.days} jours` },
          ]}
        />
      </Panel>

      <Panel title="Avant d’envoyer votre demande">
        <ul className="flex flex-col gap-3">
          <Requirement
            title="Numéro de téléphone vérifié"
            detail="+229 01 97 00 00 00 — confirmé par SMS"
            done
          />
          <Requirement title="Pièce d’identité" detail="Vérifiée le 3 novembre 2026" done />
          <Requirement
            title="Permis de conduire"
            detail="Obligatoire pour conduire vous-même. Vérification en moins de 24 h."
            done={false}
            action="Ajouter"
          />
        </ul>
      </Panel>

      <Panel title="Message au propriétaire">
        <label htmlFor="message" className="sr-only">
          Message au propriétaire
        </label>
        <textarea
          id="message"
          rows={3}
          defaultValue="Bonjour, je viens pour un mariage à Ouidah le 13. Je récupère le véhicule moi-même."
          className="rounded-md border border-strong bg-surface px-4 py-3 text-body focus-visible:outline-2 focus-visible:outline-focus"
        />
      </Panel>

      <Panel title="Prix">
        <PriceLines
          lines={[
            {
              label: `${formatFcfa(v.dailyPrice)} × ${booking.days} jours`,
              amount: bookingPrice.base,
            },
            {
              label: `Réduction semaine (${booking.weeklyDiscount} %)`,
              amount: -bookingPrice.discount,
            },
          ]}
          total={bookingPrice.total}
          totalLabel="Prix de la location"
        />
        <p className="rounded-md bg-subtle px-4 py-3 text-small text-secondary">
          Caution : {formatFcfa(booking.deposit)}, en plus du prix et restituée après l’état des
          lieux de retour.
        </p>
      </Panel>

      <div className="flex flex-col gap-3">
        <p className="text-small text-secondary">
          Le propriétaire a 24 h pour répondre. Vous ne payez qu’après son accord. Annulation
          gratuite jusqu’à 48 h avant le départ.
        </p>
        <Link href="/maquettes/reservation/envoyee" className={buttonClasses({ fullWidth: true })}>
          Envoyer la demande
        </Link>
      </div>
    </PublicFrame>
  );
}
