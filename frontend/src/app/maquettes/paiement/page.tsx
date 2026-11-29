import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, bookingSteps, featured as v } from '../_components/data';
import { PageHeading, PublicFrame } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Choice, Panel, PriceLines, Stepper, TrustNote } from '../_components/ui';

export const metadata: Metadata = { title: 'Paiement' };

const methods = [
  { value: 'mtn', title: 'MTN Mobile Money', detail: 'Validez sur votre téléphone' },
  { value: 'moov', title: 'Moov Money', detail: 'Validez sur votre téléphone' },
  { value: 'celtiis', title: 'Celtiis Cash', detail: 'Validez sur votre téléphone' },
  { value: 'carte', title: 'Carte bancaire', detail: 'Visa ou Mastercard' },
];

export default function PaymentMockup() {
  const toPay = bookingPrice.total + booking.deposit;
  return (
    <PublicFrame signedIn>
      <Stepper steps={bookingSteps} current={2} />
      <PageHeading
        title="Paiement"
        intro={
          <>
            {v.owner} a accepté votre demande. Payez avant <strong>ce soir, 23 h 30</strong> pour
            garder le véhicule.
          </>
        }
      />

      <Panel title="Récapitulatif">
        <p className="text-small text-secondary">
          {v.make} {v.model} · du 12 au 19 décembre ({booking.days} jours)
        </p>
        <PriceLines
          lines={[
            { label: 'Prix de la location', amount: bookingPrice.total },
            {
              label: 'Caution',
              hint: 'Restituée après l’état des lieux de retour',
              amount: booking.deposit,
            },
          ]}
          total={toPay}
        />
      </Panel>

      <Panel title="Moyen de paiement">
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Moyen de paiement</legend>
          {methods.map((method) => (
            <Choice
              key={method.value}
              name="moyen"
              defaultChecked={method.value === 'mtn'}
              {...method}
            />
          ))}
        </fieldset>
        <TextField
          label="Numéro Mobile Money"
          type="tel"
          inputMode="numeric"
          defaultValue="01 97 00 00 00"
          hint="Indicatif +229. Vous recevrez une demande de confirmation sur ce numéro."
        />
      </Panel>

      <TrustNote>
        Votre argent est conservé par Dohoun et n’est versé au propriétaire qu’au départ de la
        location, une fois l’état des lieux signé par vous deux. En cas d’annulation par le
        propriétaire, vous êtes remboursé intégralement.
      </TrustNote>

      <Link href="/maquettes/paiement/confirme" className={buttonClasses({ fullWidth: true })}>
        <Icon name="phone" />
        Payer {formatFcfa(toPay)}
      </Link>
    </PublicFrame>
  );
}
