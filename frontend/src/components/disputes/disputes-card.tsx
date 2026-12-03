'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import {
  type BookingDisputes,
  disputePath,
  disputeReasonLabels,
  isOpenDispute,
  sideOf,
} from '@/lib/disputes';
import type { ReviewAudience } from '@/lib/reviews';
import { DisputeStatusBadge } from './dispute-thread';

// Réservations sur lesquelles un litige peut exister : départ passé, location en cours ou terminée,
// ou annulée après un locataire absent.
const WITH_DISPUTES = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

// Sur la page de la réservation : signaler un problème, ou suivre le litige en cours.
export function DisputesCard({
  bookingId,
  audience,
  bookingStatus,
}: {
  bookingId: string;
  audience: ReviewAudience;
  bookingStatus: string;
}) {
  const possible = WITH_DISPUTES.includes(bookingStatus);
  const [state, setState] = useState<BookingDisputes | null>(null);

  useEffect(() => {
    if (!possible) return;
    void call(
      api.GET('/api/v1/bookings/{id}/disputes', { params: { path: { id: bookingId } } }),
    ).then((result) => {
      if (result.ok) setState(result.data);
    });
  }, [bookingId, possible, bookingStatus]);

  if (!possible || !state) return null;
  const latest = state.disputes[0];
  const canOpen = state.canOpen.reasons.length > 0;
  if (!latest && !canOpen) return null;
  const href = disputePath(audience, bookingId);

  if (!latest) {
    return (
      <Card
        title="Un problème ?"
        description={
          state.canOpen.reasons.includes('RENTER_NO_SHOW')
            ? 'Le locataire ne s’est pas présenté ? Signalez-le à Dohoun.'
            : 'Véhicule non conforme, retard ou autre désaccord : Dohoun examine la situation avec les deux parties.'
        }
      >
        <Link href={href} className={buttonClasses({ variant: 'secondary', className: 'w-fit' })}>
          Signaler un problème
        </Link>
      </Card>
    );
  }

  const open = isOpenDispute(latest.status);
  const awaitingMe = latest.status === 'OPEN' && latest.openedBy !== sideOf(audience);
  return (
    <Card title={`Litige ${latest.reference}`} description={disputeReasonLabels[latest.reason]}>
      <DisputeStatusBadge status={latest.status} />
      {awaitingMe && (
        <p className="text-small">Répondez avant le {formatDeadline(latest.respondBy)}.</p>
      )}
      {latest.status === 'IN_REVIEW' && (
        <p className="text-small text-secondary">
          Décision visée avant le {formatDeadline(latest.decideBy)}.
        </p>
      )}
      <Link
        href={href}
        className={buttonClasses({ variant: open ? 'primary' : 'secondary', className: 'w-fit' })}
      >
        {open ? 'Suivre le litige' : 'Voir le litige'}
      </Link>
    </Card>
  );
}
