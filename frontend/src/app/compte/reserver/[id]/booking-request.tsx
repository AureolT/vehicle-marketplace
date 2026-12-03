'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { PhoneSetup } from '@/components/account/phone-setup';
import { PriceBreakdown } from '@/components/bookings/booking-ui';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import type { ListingDetail } from '@/lib/api/server';
import { type BookingEligibility, draftMessage } from '@/lib/bookings';
import { dayLabel } from '@/lib/calendar';
import { useCurrentUser } from '@/lib/current-user';
import { personVerificationLabels } from '@/lib/labels';
import { formatFcfa } from '@/lib/vehicles';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_MAX = 500;

type ApiError = { statusCode?: number; code?: string; message?: string | string[] };

const firstMessage = (error: unknown) => {
  const message = (error as ApiError | undefined)?.message;
  const text = Array.isArray(message) ? message.join(' ') : message;
  return text?.replace(/^\w+: /, '') ?? 'Connexion impossible. Vérifiez votre réseau et réessayez.';
};

function Requirement({
  done,
  title,
  detail,
  children,
}: {
  done: boolean;
  title: string;
  detail: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2 border-t border-default pt-3 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-body font-medium">{title}</span>
          <span className="text-small text-secondary">{detail}</span>
        </div>
        <span
          className={
            done
              ? 'shrink-0 rounded-sm bg-success-subtle px-2 py-0.5 text-caption text-success'
              : 'shrink-0 rounded-sm bg-accent-subtle px-2 py-0.5 text-caption text-primary'
          }
        >
          {done ? 'Fait' : 'À faire'}
        </span>
      </div>
      {!done && children}
    </li>
  );
}

export function BookingRequest() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useCurrentUser();
  const messageId = useId();

  const startsOn = params.get('debut') ?? '';
  const endsOn = params.get('fin') ?? '';
  const withDriver = params.get('chauffeur') === 'avec';
  const datesValid = DAY.test(startsOn) && DAY.test(endsOn);
  const here = `/compte/reserver/${id}?${params.toString()}`;

  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [eligibility, setEligibility] = useState<BookingEligibility | null>(null);
  const [message, setMessage] = useState(() => draftMessage.read(id));
  const [error, setError] = useState<{ text: string; mine?: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [listingReloads, setListingReloads] = useState(0);
  const [eligibilityReloads, setEligibilityReloads] = useState(0);

  useEffect(() => {
    if (!datesValid) return;
    void call(
      api.GET('/api/v1/listings/{id}', {
        params: {
          path: { id },
          query: { startsOn, endsOn, ...(withDriver ? { withDriver: 'true' as const } : {}) },
        },
      }),
    ).then((result) => {
      if (result.ok) {
        setListing(result.data);
        setProblem(null);
      } else if ((result.error as ApiError | undefined)?.statusCode === 400) {
        setProblem(firstMessage(result.error));
      } else setLoadFailed(true);
    });
  }, [id, startsOn, endsOn, withDriver, datesValid, listingReloads]);

  useEffect(() => {
    if (!datesValid) return;
    void call(
      api.GET('/api/v1/bookings/eligibility', {
        params: { query: { withDriver: withDriver ? 'true' : 'false' } },
      }),
    ).then((result) => {
      if (result.ok) setEligibility(result.data);
    });
  }, [withDriver, datesValid, user.phoneVerified, eligibilityReloads]);

  const reloadListing = () => setListingReloads((count) => count + 1);
  const reloadEligibility = () => setEligibilityReloads((count) => count + 1);

  if (!datesValid) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h1">Demande de réservation</h1>
        <FormAlert>Choisissez vos dates sur la fiche du véhicule avant de réserver.</FormAlert>
        <Link href={`/vehicules/${id}`} className={buttonClasses({ variant: 'secondary' })}>
          Revenir à la fiche
        </Link>
      </div>
    );
  }
  if (loadFailed) {
    return (
      <FormAlert>
        Ce véhicule n’est plus disponible. <Link href="/">Chercher un autre véhicule</Link>
      </FormAlert>
    );
  }
  if (problem) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h1">Demande de réservation</h1>
        <FormAlert>{problem.charAt(0).toUpperCase() + problem.slice(1)}.</FormAlert>
        <Link
          href={`/vehicules/${id}?debut=${startsOn}&fin=${endsOn}`}
          className={buttonClasses({ variant: 'secondary' })}
        >
          Choisir d’autres dates
        </Link>
      </div>
    );
  }
  if (!listing || !eligibility) return <p className="text-body text-secondary">Chargement…</p>;

  const quote = listing.quote;
  const canSend = eligibility.eligible && listing.available === true && quote !== null && !busy;
  const verificationLink = (anchor: string) =>
    `/compte/verification?suite=${encodeURIComponent(here)}#${anchor}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await call(
      api.POST('/api/v1/bookings', {
        body: {
          vehicleId: id,
          startsOn,
          endsOn,
          withDriver,
          message: message.trim() || undefined,
          expectedTotalAmount: quote.totalAmount,
        },
      }),
    );
    if (result.ok) {
      draftMessage.save(id, '');
      router.push(`/compte/reservations/${result.data.id}?envoyee=1`);
      return;
    }
    setBusy(false);
    const failure = result.error as ApiError | undefined;
    if (failure?.code === 'BOOKING_PRICE_CHANGED') {
      reloadListing();
      setNotice(
        'Le prix de ces dates vient de changer. Vérifiez le nouveau montant avant d’envoyer.',
      );
    } else if (failure?.code === 'BOOKING_DATES_UNAVAILABLE') {
      reloadListing();
      setError({ text: 'Ces dates viennent d’être réservées. Choisissez d’autres dates.' });
    } else if (failure?.code === 'BOOKING_REQUIREMENTS_MISSING') {
      reloadEligibility();
      setError({ text: firstMessage(result.error) });
    } else if (failure?.code === 'BOOKING_ALREADY_REQUESTED') {
      setError({ text: 'Vous avez déjà une demande pour ce véhicule sur ces dates.', mine: true });
    } else {
      setError({ text: firstMessage(result.error) });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link
          href={`/vehicules/${id}?debut=${startsOn}&fin=${endsOn}${withDriver ? '&chauffeur=avec' : ''}`}
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Retour à la fiche
        </Link>
        <h1 className="text-h1">Demande de réservation</h1>
      </div>

      <Card title={`${listing.make} ${listing.model} ${listing.year}`}>
        <div className="flex gap-4">
          {listing.coverPhoto && (
            // eslint-disable-next-line @next/next/no-img-element -- miniature mise en cache par l'API
            <img
              src={listing.coverPhoto.thumbnailUrl}
              alt=""
              className="h-20 w-28 shrink-0 rounded-md bg-subtle object-cover"
            />
          )}
          <dl className="grid flex-1 gap-1 text-small sm:grid-cols-2">
            <div>
              <dt className="text-secondary">Proposé par</dt>
              <dd>
                {listing.publisher.displayName} · {listing.publisher.badge}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Lieu de remise</dt>
              <dd>
                {listing.district}, {listing.city.name}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Dates</dt>
              <dd>
                Du {dayLabel(startsOn)} au {dayLabel(endsOn)}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Conduite</dt>
              <dd>{withDriver ? 'Avec chauffeur' : 'Vous conduisez vous-même'}</dd>
            </div>
          </dl>
        </div>
        {listing.available === false && (
          <FormAlert>
            Ces dates ne sont plus libres pour ce véhicule.{' '}
            <Link href={`/vehicules/${id}`} className="underline">
              Choisir d’autres dates
            </Link>
          </FormAlert>
        )}
      </Card>

      <Card
        title="Avant d’envoyer votre demande"
        description="Sur Dohoun, chaque locataire est vérifié : c’est ce qui rassure les propriétaires."
      >
        <ul className="flex flex-col gap-3">
          <Requirement
            done={eligibility.phoneVerified}
            title="Numéro de téléphone vérifié"
            detail={
              eligibility.phoneVerified
                ? (user.phone ?? 'Confirmé par SMS')
                : 'Le propriétaire pourra vous joindre une fois la réservation confirmée.'
            }
          >
            <PhoneSetup onDone={reloadEligibility} />
          </Requirement>
          <Requirement
            done={eligibility.identity === 'VERIFIED'}
            title="Pièce d’identité"
            detail={personVerificationLabels[eligibility.identity]}
          >
            {eligibility.identity !== 'PENDING' && (
              <Link
                href={verificationLink('identite')}
                className="text-small font-medium text-brand"
              >
                Faire vérifier ma pièce d’identité
              </Link>
            )}
          </Requirement>
          {eligibility.driverLicense !== null && (
            <Requirement
              done={eligibility.driverLicense === 'VERIFIED'}
              title="Permis de conduire"
              detail={`Obligatoire pour conduire vous-même. ${personVerificationLabels[eligibility.driverLicense]}`}
            >
              {eligibility.driverLicense !== 'PENDING' && (
                <Link
                  href={verificationLink('permis')}
                  className="text-small font-medium text-brand"
                >
                  Faire vérifier mon permis
                </Link>
              )}
            </Requirement>
          )}
        </ul>
        {(eligibility.identity === 'PENDING' || eligibility.driverLicense === 'PENDING') && (
          <p className="text-small text-secondary">
            Vos pièces sont en cours d’examen (moins de 24 h). Votre réservation reste ici : revenez
            sur cette page une fois la vérification terminée.
          </p>
        )}
      </Card>

      {/* Formulaire séparé : la vérification du numéro, plus haut, a ses propres formulaires. */}
      <form onSubmit={submit} className="flex flex-col gap-6">
        <Card
          title="Message au propriétaire"
          description="Facultatif : le motif du voyage, l’heure de prise en charge…"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={messageId} className="sr-only">
              Message au propriétaire
            </label>
            <textarea
              id={messageId}
              name="message"
              rows={3}
              maxLength={MESSAGE_MAX}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                draftMessage.save(id, event.target.value);
              }}
              className="rounded-md border border-strong bg-surface px-3 py-2 text-body text-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus"
            />
            <p className="text-right text-caption text-secondary">
              {message.length} / {MESSAGE_MAX}
            </p>
          </div>
        </Card>

        {quote && (
          <Card title="Prix">
            <PriceBreakdown
              price={{
                dailyPrice: listing.dailyPrice,
                days: quote.days,
                baseAmount: quote.rentalAmount,
                discountPercent: quote.discountPercent,
                discountAmount: quote.discountAmount,
                driverAmount: quote.driverAmount,
                totalAmount: quote.totalAmount,
                depositAmount: quote.depositAmount,
              }}
            />
          </Card>
        )}

        {notice && <FormAlert tone="info">{notice}</FormAlert>}
        {error && (
          <FormAlert>
            {error.text}{' '}
            {error.mine && (
              <Link href="/compte/reservations" className="underline">
                Voir mes réservations
              </Link>
            )}
          </FormAlert>
        )}

        <div className="flex flex-col gap-2">
          <Button type="submit" fullWidth disabled={!canSend}>
            {busy
              ? 'Envoi…'
              : `Envoyer la demande${quote ? ` · ${formatFcfa(quote.totalAmount)}` : ''}`}
          </Button>
          <p className="text-center text-small text-secondary">
            Le propriétaire a 24 h pour répondre. Vous ne payez qu’après son accord, dans les 12 h.
            Annulation gratuite jusqu’à 48 h avant le départ.
          </p>
        </div>
      </form>
    </div>
  );
}
