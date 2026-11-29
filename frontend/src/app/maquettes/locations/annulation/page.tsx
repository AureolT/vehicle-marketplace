import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { booking, bookingPrice, featured as v } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Facts, Panel, PriceLines } from '../../_components/ui';

export const metadata: Metadata = { title: 'Annuler la réservation' };

export default function CancelMockup() {
  const paid = bookingPrice.total + booking.deposit;
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="Annuler la réservation"
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <Panel>
        <Facts
          items={[
            { label: 'Véhicule', value: `${v.make} ${v.model} · ${v.owner}` },
            { label: 'Dates', value: 'du 12 au 19 décembre 2026' },
          ]}
        />
      </Panel>

      <Panel title="Politique d’annulation">
        <div className="flex flex-col gap-2">
          <div className="flex h-3 overflow-hidden rounded-full">
            <span className="w-3/4 bg-brand" />
            <span className="w-1/4 bg-accent" />
          </div>
          <div className="grid grid-cols-[3fr_1fr] gap-2 text-caption">
            <span className="flex flex-col">
              <span className="font-medium text-brand">Remboursement total</span>
              <span className="text-secondary">jusqu’au jeu. 10 déc., 9 h</span>
            </span>
            <span className="flex flex-col text-right">
              <span className="font-medium">50 % du prix retenu</span>
              <span className="text-secondary">dans les 48 h</span>
            </span>
          </div>
        </div>
        <p className="flex items-center gap-2 rounded-md bg-brand-subtle px-4 py-3 text-small text-brand">
          <Icon name="check" className="size-4" />
          Vous annulez aujourd’hui, plus de 48 h avant le départ : tout vous est rendu.
        </p>
      </Panel>

      <Panel title="Ce que vous récupérez">
        <PriceLines
          lines={[
            { label: 'Prix de la location', amount: bookingPrice.total },
            { label: 'Caution', amount: booking.deposit },
          ]}
          total={paid}
          totalLabel="Remboursé"
        />
        <p className="text-small text-secondary">
          Sur votre MTN Mobile Money 01 97 •• •• 00, le moyen utilisé pour payer. Vous recevrez une
          notification et un e-mail dès le remboursement.
        </p>
      </Panel>

      <SelectField
        label="Pourquoi annulez-vous ? (facultatif)"
        defaultValue=""
        options={[
          { value: '', label: 'Choisir une raison' },
          { value: 'plans', label: 'Mes plans ont changé' },
          { value: 'autre-vehicule', label: 'J’ai trouvé un autre véhicule' },
          { value: 'proprietaire', label: 'Problème avec le propriétaire' },
          { value: 'autre', label: 'Autre raison' },
        ]}
      />

      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <Link href="/maquettes/locations/detail" className={buttonClasses({ fullWidth: true })}>
          Garder ma réservation
        </Link>
        <Link
          href="/maquettes/locations"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Confirmer l’annulation
        </Link>
      </div>
      <p className="text-center text-caption text-secondary">
        {booking.owner} est prévenu immédiatement et les dates sont libérées. L’annulation est
        définitive.
      </p>
    </AccountFrame>
  );
}
