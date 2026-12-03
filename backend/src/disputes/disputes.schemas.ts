import { z } from 'zod';
import { PARTY_REASONS } from './dispute-rules.js';

const reasonSchema = z
  .enum(['DEPOSIT', 'VEHICLE_PROBLEM', 'RENTER_NO_SHOW', 'LATE_RETURN', 'OTHER'])
  .meta({
    id: 'DisputeReason',
    description:
      'DEPOSIT : désaccord sur la caution (ouvert par la contestation d’une retenue) ; VEHICLE_PROBLEM : véhicule non conforme ou en panne ; RENTER_NO_SHOW : locataire absent au départ ; LATE_RETURN : retard ou véhicule non rendu ; OTHER : autre',
  });

const statusSchema = z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'WITHDRAWN']).meta({
  id: 'DisputeStatus',
  description:
    'OPEN : en attente de la réponse de l’autre partie ; IN_REVIEW : en analyse par Dohoun ; RESOLVED : tranché ; WITHDRAWN : retiré',
});

const text = (max: number) => z.string().trim().min(1).max(max);

// Champs d'un envoi multipart : le texte, puis jusqu'à 5 fichiers sous le nom `files`.
export const openDisputeSchema = z
  .object({
    reason: z.enum(PARTY_REASONS),
    description: text(2000),
  })
  .meta({ id: 'OpenDispute' });
export type OpenDispute = z.infer<typeof openDisputeSchema>;

export const disputeMessageInputSchema = z
  .object({ body: text(2000) })
  .meta({ id: 'NewDisputeMessage' });
export type DisputeMessageInput = z.infer<typeof disputeMessageInputSchema>;

const fileSchema = z.object({
  id: z.uuid(),
  contentType: z.string(),
  url: z.string().meta({ description: 'Lien de lecture signé, valable 5 minutes' }),
});

const messageSchema = z
  .object({
    id: z.uuid(),
    authorRole: z.enum(['RENTER', 'OWNER', 'OPERATOR']),
    author: z.string().meta({ description: 'Prénom et initiale, ou « Dohoun » pour l’opératrice' }),
    mine: z.boolean(),
    body: z.string(),
    files: z.array(fileSchema),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'DisputeMessage' });

const decisionSchema = z
  .object({
    text: z.string(),
    depositToOwnerAmount: z.int().meta({ description: 'Part de la caution versée au loueur' }),
    depositToRenterAmount: z.int().meta({ description: 'Part de la caution rendue au locataire' }),
    renterRefundAmount: z.int().meta({ description: 'Remboursement au locataire sur le prix' }),
    commissionRefundAmount: z
      .int()
      .nullable()
      .meta({ description: 'Commission rendue par Dohoun (loueur et opératrice seulement)' }),
    payoutReductionAmount: z
      .int()
      .nullable()
      .meta({ description: 'Retiré des versements retenus (loueur et opératrice seulement)' }),
    ownerDebtAmount: z
      .int()
      .nullable()
      .meta({ description: 'Dette du loueur, retenue sur ses versements suivants' }),
    ownerPayoutAmount: z
      .int()
      .nullable()
      .meta({ description: 'Locataire absent : versé au loueur, commission déduite' }),
    resolvedAt: z.iso.datetime(),
  })
  .meta({ id: 'DisputeDecision' });

export const disputeSchema = z
  .object({
    id: z.uuid(),
    reference: z.string().meta({ example: 'LIT-7Q2K9M' }),
    bookingId: z.uuid(),
    reason: reasonSchema,
    status: statusSchema,
    openedBy: z.enum(['RENTER', 'OWNER']),
    automatic: z.boolean().meta({ description: 'Ouvert par la contestation d’une retenue' }),
    description: z.string(),
    contestedAmount: z.int(),
    respondBy: z.iso.datetime(),
    decideBy: z.iso.datetime(),
    respondedAt: z.iso.datetime().nullable(),
    reviewStartedAt: z.iso.datetime().nullable(),
    withdrawnAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    canWrite: z.boolean(),
    canWithdraw: z.boolean(),
    decision: decisionSchema.nullable(),
    messages: z.array(messageSchema),
  })
  .meta({ id: 'Dispute' });

export const bookingDisputesSchema = z
  .object({
    canOpen: z.object({
      reasons: z.array(z.enum(PARTY_REASONS)).meta({
        description: 'Motifs ouverts à ce compte, vide si un litige ne peut pas être ouvert',
      }),
      refusal: z
        .string()
        .nullable()
        .meta({ description: 'Pourquoi aucun litige ne peut être ouvert' }),
    }),
    disputes: z.array(disputeSchema).meta({ description: 'Du plus récent au plus ancien' }),
  })
  .meta({ id: 'BookingDisputes' });

// Opératrice.

export const disputeListQuerySchema = z.object({
  state: z
    .enum(['open', 'closed'])
    .default('open')
    .meta({ description: 'open : à traiter, par échéance ; closed : tranchés ou retirés' }),
  page: z.coerce.number().int().min(1).default(1),
});
export type DisputeListQuery = z.infer<typeof disputeListQuerySchema>;

const disputeSummarySchema = z
  .object({
    id: z.uuid(),
    reference: z.string(),
    reason: reasonSchema,
    status: statusSchema,
    openedBy: z.enum(['RENTER', 'OWNER']),
    automatic: z.boolean(),
    bookingId: z.uuid(),
    bookingReference: z.string(),
    vehicle: z.string(),
    renter: z.string(),
    owner: z.string(),
    contestedAmount: z.int(),
    respondBy: z.iso.datetime(),
    decideBy: z.iso.datetime(),
    overdue: z.boolean().meta({ description: 'Date de décision visée dépassée' }),
    createdAt: z.iso.datetime(),
    closedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'DisputeSummary' });

export const disputePageSchema = z
  .object({
    data: z.array(disputeSummarySchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'DisputePage' });

export const decisionInputSchema = z
  .object({
    depositToOwnerAmount: z.int().min(0),
    renterRefundAmount: z.int().min(0),
    decision: text(2000).meta({ description: 'Explication, lue par les deux parties' }),
  })
  .meta({ id: 'DisputeDecisionInput' });
export type DecisionInputBody = z.infer<typeof decisionInputSchema>;

export const decisionPreviewInputSchema = decisionInputSchema
  .omit({ decision: true })
  .meta({ id: 'DisputeDecisionPreviewInput' });

export const decisionPreviewSchema = z
  .object({
    depositToOwnerAmount: z.int(),
    depositToRenterAmount: z.int(),
    renterRefundAmount: z.int(),
    commissionRefundAmount: z.int(),
    payoutReductionAmount: z.int(),
    ownerDebtAmount: z.int(),
    ownerPayoutAmount: z.int(),
  })
  .meta({ id: 'DisputeDecisionPreview' });

const inspectionPhotoSchema = z.object({
  kind: z.string(),
  url: z.string(),
  takenAt: z.iso.datetime(),
});

const dossierInspectionSchema = z.object({
  kind: z.enum(['DEPARTURE', 'RETURN']),
  status: z.string(),
  odometerKm: z.int().nullable(),
  fuelLevel: z.string().nullable(),
  cleanliness: z.string().nullable(),
  notes: z.string().nullable(),
  submittedAt: z.iso.datetime().nullable(),
  answeredAt: z.iso.datetime().nullable(),
  retentionAmount: z.int(),
  retentionReason: z.string().nullable(),
  retentionComment: z.string().nullable(),
  renterComment: z.string().nullable(),
  photos: z.array(inspectionPhotoSchema),
  damages: z.array(
    z.object({ area: z.string(), description: z.string(), photos: z.array(inspectionPhotoSchema) }),
  ),
});

export const disputeDossierSchema = z
  .object({
    dispute: disputeSchema,
    booking: z.object({
      id: z.uuid(),
      reference: z.string(),
      status: z.string(),
      vehicle: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      days: z.int(),
      withDriver: z.boolean(),
      totalAmount: z.int(),
      depositAmount: z.int(),
      commissionRateBps: z.int(),
      startedAt: z.iso.datetime().nullable(),
      completedAt: z.iso.datetime().nullable(),
      renter: z.object({
        id: z.uuid(),
        name: z.string(),
        email: z.string(),
        phone: z.string().nullable(),
      }),
      owner: z.object({
        name: z.string(),
        agency: z.boolean(),
        profileId: z.uuid().meta({ description: 'Compte du propriétaire ou agence' }),
      }),
    }),
    contract: z
      .object({ templateVersion: z.int(), sha256: z.string(), createdAt: z.iso.datetime() })
      .nullable(),
    inspections: z.array(dossierInspectionSchema),
    payments: z.array(
      z.object({
        id: z.uuid(),
        status: z.string(),
        method: z.string(),
        amount: z.int(),
        applied: z.boolean(),
        completedAt: z.iso.datetime().nullable(),
      }),
    ),
    transfers: z.array(
      z.object({
        id: z.uuid(),
        kind: z.enum(['REFUND', 'PAYOUT']),
        reason: z.string(),
        status: z.string(),
        waitingFor: z.string().nullable(),
        amount: z.int(),
        grossAmount: z.int(),
        createdAt: z.iso.datetime(),
      }),
    ),
    history: z.array(
      z.object({
        toStatus: z.string(),
        fromStatus: z.string().nullable(),
        createdAt: z.iso.datetime(),
      }),
    ),
    limits: z.object({
      noShow: z.boolean(),
      depositHeld: z.int(),
      maxRenterRefund: z.int(),
      heldPayoutAmount: z.int(),
      suggested: z.object({ depositToOwnerAmount: z.int(), renterRefundAmount: z.int() }),
    }),
  })
  .meta({ id: 'DisputeDossier' });
