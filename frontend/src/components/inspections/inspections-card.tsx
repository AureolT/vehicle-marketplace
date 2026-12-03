'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import type { ContractAudience } from '@/lib/contracts';
import { formatDateTime } from '@/lib/labels';
import {
  inspectionPageOf,
  type InspectionSlug,
  type InspectionState,
  kindTitles,
} from '@/lib/inspections';
import { NotProvidedPanel } from './not-provided';

// Où en est un état des lieux, et ce que le compte peut y faire.
function progress(state: InspectionState): { text: string; action: string; primary: boolean } {
  const { inspection } = state;
  const renter = state.party === 'RENTER';
  if (inspection?.status === 'SIGNED') {
    return {
      text: `${inspection.kind === 'RETURN' ? 'Accepté' : 'Signé'} le ${formatDateTime(inspection.answeredAt!)}`,
      action: 'Voir',
      primary: false,
    };
  }
  if (inspection?.status === 'CONTESTED') {
    return { text: 'Retenue contestée', action: 'Voir', primary: false };
  }
  if (inspection?.status === 'SUBMITTED') {
    if (inspection.kind === 'RETURN') {
      return renter
        ? {
            text: `À examiner avant le ${formatDeadline(inspection.respondBy!)}`,
            action: 'Examiner',
            primary: state.signable,
          }
        : { text: 'En attente de la réponse du locataire', action: 'Voir', primary: false };
    }
    return renter
      ? { text: 'À vérifier et signer', action: 'Vérifier et signer', primary: state.signable }
      : { text: 'En attente de la signature du locataire', action: 'Voir', primary: false };
  }
  if (renter) {
    return {
      text: inspection?.version ? 'En correction par le loueur' : 'Pas encore envoyé par le loueur',
      action: 'Voir',
      primary: false,
    };
  }
  if (state.editable) {
    return {
      text: inspection
        ? 'En cours de saisie'
        : state.kind === 'RETURN'
          ? 'À faire au retour du véhicule'
          : 'À faire à la remise du véhicule',
      action: inspection ? 'Continuer' : 'Faire l’état des lieux',
      primary: true,
    };
  }
  return {
    text:
      new Date(state.opensAt) > new Date()
        ? `S’ouvre le ${formatDeadline(state.opensAt)}`
        : 'Pas disponible pour le moment',
    action: 'Voir',
    primary: false,
  };
}

function useInspection(bookingId: string, kind: InspectionSlug, enabled: boolean) {
  const [state, setState] = useState<InspectionState | null>(null);
  useEffect(() => {
    if (!enabled) return;
    void call(
      api.GET('/api/v1/bookings/{id}/inspections/{kind}', {
        params: { path: { id: bookingId, kind } },
      }),
    ).then((result) => setState(result.ok ? result.data : null));
  }, [bookingId, kind, enabled]);
  return state;
}

// Sur la réservation, la demande reçue ou la mission : les états des lieux et leur avancement.
export function InspectionsCard({
  bookingId,
  audience,
  bookingStatus,
}: {
  bookingId: string;
  audience: ContractAudience;
  bookingStatus: string;
}) {
  const active = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].includes(bookingStatus);
  const started = ['IN_PROGRESS', 'COMPLETED'].includes(bookingStatus);
  const departure = useInspection(bookingId, 'departure', active);
  const ret = useInspection(bookingId, 'return', started);
  if (!active || !departure) return null;
  const rows: [InspectionSlug, InspectionState][] = [
    ['departure', departure],
    ...(started && ret ? [['return', ret] as [InspectionSlug, InspectionState]] : []),
  ];
  return (
    <Card
      title="État des lieux"
      description="Photos et relevés du véhicule, signés par vous deux : au départ, puis au retour."
    >
      <ul className="flex flex-col gap-4">
        {rows.map(([kind, state]) => {
          const step = progress(state);
          return (
            <li
              key={kind}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="flex flex-col">
                <span className="font-medium">{kindTitles[kind]}</span>
                <span className="text-small text-secondary">{step.text}</span>
              </span>
              <Link
                href={inspectionPageOf(bookingId, audience, kind)}
                className={buttonClasses({
                  variant: step.primary ? 'primary' : 'secondary',
                  size: 'sm',
                })}
              >
                {step.action}
              </Link>
            </li>
          );
        })}
      </ul>
      {audience === 'renter' && <NotProvidedPanel bookingId={bookingId} state={departure} />}
    </Card>
  );
}
