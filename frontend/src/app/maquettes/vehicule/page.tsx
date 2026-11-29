import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { formatFcfa } from '@/lib/vehicles';
import { booking, bookingPrice, featured as v, reviews } from '../_components/data';
import { PublicFrame } from '../_components/frames';
import { Icon, type IconName } from '../_components/icons';
import {
  Avatar,
  Badge,
  Choice,
  Panel,
  PhotoPlaceholder,
  PriceLines,
  Rating,
  Stars,
} from '../_components/ui';

export const metadata: Metadata = { title: 'Fiche véhicule' };

const specs: { icon: IconName; label: string }[] = [
  { icon: 'seat', label: `${v.seats} places` },
  { icon: 'gear', label: v.transmission },
  { icon: 'fuel', label: v.fuel },
  { icon: 'steering', label: v.driver },
];

const checks = ['Carte grise', 'Assurance valide jusqu’au 30/06/2027', 'Visite technique à jour'];

function BookingBox() {
  return (
    <Panel className="lg:sticky lg:top-6">
      <p>
        <span className="text-h2">{formatFcfa(v.dailyPrice)}</span>
        <span className="text-secondary"> / jour</span>
      </p>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Début" type="date" defaultValue="2026-12-12" />
        <TextField label="Fin" type="date" defaultValue="2026-12-19" />
      </div>
      <p className="flex items-start gap-2 text-caption text-secondary">
        <Icon name="calendar" className="size-4" />
        De 2 à 30 jours · départ possible à partir de demain · dates déjà prises grisées dans le
        calendrier
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Conduite</legend>
        <Choice name="conduite" value="sans" title="Je conduis" defaultChecked />
        <Choice
          name="conduite"
          value="avec"
          title="Avec chauffeur"
          detail="+ 10 000 FCFA par jour"
        />
      </fieldset>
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
      <p className="text-caption text-secondary">
        Caution de {formatFcfa(booking.deposit)} en plus, restituée après le retour du véhicule.
      </p>
      <Link href="/maquettes/reservation" className={buttonClasses({ fullWidth: true })}>
        Demander à réserver
      </Link>
      <p className="text-center text-caption text-secondary">
        Aucun paiement avant l’accord du propriétaire.
      </p>
    </Panel>
  );
}

export default function VehicleMockup() {
  return (
    <PublicFrame wide>
      <div className="flex flex-col gap-3">
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
          <PhotoPlaceholder label="Vue avant" className="sm:row-span-2 sm:aspect-auto" />
          <PhotoPlaceholder label="Vue arrière" tone={1} className="max-sm:hidden" />
          <PhotoPlaceholder label="Intérieur" tone={2} className="max-sm:hidden" />
        </div>
        <p className="text-caption text-secondary">4 photos · prises par le propriétaire</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge>{v.category}</Badge>
              <Badge tone="success">
                <Icon name="shield" className="size-3.5" />
                Documents vérifiés
              </Badge>
            </div>
            <h1 className="text-h1">
              {v.make} {v.model} {v.year}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-secondary">
              <Rating value={v.rating} count={v.reviews} />
              <span className="flex items-center gap-1">
                <Icon name="pin" className="size-4" />
                {v.district}, {v.city}
              </span>
            </p>
          </div>

          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {specs.map(({ icon, label }) => (
              <li
                key={label}
                className="flex flex-col gap-2 rounded-md border border-default bg-surface p-3 text-small"
              >
                <Icon name={icon} className="text-brand" />
                {label}
              </li>
            ))}
          </ul>

          <section className="flex flex-col gap-2">
            <h2 className="text-h3">Description</h2>
            <p className="text-body text-secondary">
              Corolla bien entretenue, climatisation, Bluetooth. Idéale pour les trajets en ville et
              les sorties vers Ouidah ou Porto-Novo. Kilométrage inclus : 200 km par jour, puis 100
              FCFA par km. Remise et retour à Cadjèhoun ; livraison possible à l’aéroport.
            </p>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-h3">Contrôlé par Dohoun</h2>
            <ul className="flex flex-col gap-2">
              {checks.map((check) => (
                <li key={check} className="flex items-center gap-2 text-small">
                  <Icon name="check" className="size-4 text-success" />
                  {check}
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-h3">Conditions</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-small text-secondary">
              <li>Permis de conduire depuis au moins 2 ans (sans chauffeur).</li>
              <li>Annulation gratuite jusqu’à 48 h avant le départ.</li>
              <li>Véhicule rendu avec le même niveau de carburant.</li>
            </ul>
          </section>

          <Link
            href="/maquettes/proprietaire-public"
            className="flex items-center gap-3 rounded-lg border border-default bg-surface p-4 hover:border-brand"
          >
            <Avatar name="Koffi Adjovi" size="lg" />
            <span className="flex flex-1 flex-col">
              <span className="text-body font-semibold">Proposé par {v.owner}</span>
              <span className="text-small text-secondary">
                Particulier · identité vérifiée · répond en 1 h environ
              </span>
            </span>
            <Icon name="chevron" className="text-secondary" />
          </Link>

          <section className="flex flex-col gap-4">
            <h2 className="text-h3">
              Avis ({v.reviews}) · <Rating value={v.rating} />
            </h2>
            <ul className="flex flex-col gap-4">
              {reviews.map((review) => (
                <li
                  key={review.author}
                  className="flex flex-col gap-1 border-t border-default pt-4"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-small font-medium">
                      {review.author}{' '}
                      <span className="font-normal text-secondary">· {review.date}</span>
                    </span>
                    <Stars value={review.rating} label="Note" />
                  </span>
                  <p className="text-small text-secondary">{review.text}</p>
                </li>
              ))}
            </ul>
            <p className="text-caption text-secondary">
              Seuls les locataires ayant réellement loué ce véhicule peuvent laisser un avis.
            </p>
          </section>
        </div>
        <aside id="reserver" aria-label="Réserver" className="scroll-mt-6">
          <BookingBox />
        </aside>
      </div>
      <div className="h-16 lg:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-4 border-t border-default bg-surface px-5 py-3 lg:hidden">
        <p className="flex flex-col">
          <span className="text-body font-semibold">{formatFcfa(bookingPrice.total)}</span>
          <span className="text-caption text-secondary">12 → 19 déc. · 7 jours</span>
        </p>
        <a href="#reserver" className={buttonClasses()}>
          Réserver
        </a>
      </div>
    </PublicFrame>
  );
}
