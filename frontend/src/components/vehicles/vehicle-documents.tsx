'use client';

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import type { components } from '@/lib/api/schema';
import { formatDate, formatDateTime } from '@/lib/labels';
import type { Vehicle } from '@/lib/vehicles';
import { VehicleDocumentsForm } from './vehicle-documents-form';

type Documents = components['schemas']['VehicleDocuments'];

const REMINDER_DAYS = 30;

function urgency(expiresOn: string | null): 'expired' | 'soon' | 'ok' {
  if (!expiresOn) return 'ok';
  const today = new Date().toISOString().slice(0, 10);
  if (expiresOn < today) return 'expired';
  const limit = new Date();
  limit.setUTCDate(limit.getUTCDate() + REMINDER_DAYS);
  return expiresOn <= limit.toISOString().slice(0, 10) ? 'soon' : 'ok';
}

const urgencyText = { expired: ' — expiré', soon: ' — à renouveler', ok: '' } as const;

export function VehicleDocuments({ vehicle }: { vehicle: Vehicle }) {
  const toast = useToast();
  const [documents, setDocuments] = useState<Documents | null>(null);

  useEffect(() => {
    void call(
      api.GET('/api/v1/vehicles/{id}/documents', { params: { path: { id: vehicle.id } } }),
    ).then((result) => {
      if (result.ok) setDocuments(result.data);
    });
  }, [vehicle.id]);

  if (!documents) return null;
  const rows = [
    { label: 'Assurance', expiresOn: documents.insuranceExpiresOn },
    { label: 'Visite technique', expiresOn: documents.inspectionExpiresOn },
  ];

  return (
    <Card
      id="documents"
      title="Documents du véhicule"
      description={`Vous êtes prévenu ${REMINDER_DAYS} jours avant chaque échéance ; à l’échéance, l’annonce est suspendue jusqu’à la validation des documents à jour.`}
    >
      <dl className="grid gap-x-6 gap-y-1 text-body sm:grid-cols-[auto_1fr]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-secondary">{row.label}</dt>
            <dd className={urgency(row.expiresOn) === 'ok' ? '' : 'font-medium text-danger'}>
              {row.expiresOn ? `jusqu’au ${formatDate(row.expiresOn)}` : '—'}
              {urgencyText[urgency(row.expiresOn)]}
            </dd>
          </div>
        ))}
      </dl>
      {documents.pendingRequest ? (
        <FormAlert tone="info">
          Documents à jour envoyés le {formatDateTime(documents.pendingRequest.submittedAt)}, en
          cours de vérification.
          {vehicle.status === 'PUBLISHED' && ' L’annonce reste en ligne pendant l’examen.'}
        </FormAlert>
      ) : (
        <VehicleDocumentsForm
          submitLabel="Envoyer les documents à jour"
          onSubmit={async (body) => {
            const result = await call(
              api.POST('/api/v1/vehicles/{id}/documents', {
                params: { path: { id: vehicle.id } },
                body,
              }),
            );
            if (!result.ok) {
              return toFormErrors(result.error, ['insuranceExpiresOn', 'inspectionExpiresOn']);
            }
            setDocuments(result.data);
            toast('Documents envoyés. Nous les vérifions au plus vite.');
            return null;
          }}
        />
      )}
    </Card>
  );
}
