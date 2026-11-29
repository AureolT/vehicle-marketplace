import type {
  VerificationKind,
  VerificationRejectionReason,
  VerificationStatus,
} from '../generated/prisma/client.js';
import type { NewNotification } from '../notifications/notifications.service.js';

export const REJECTION_REASON_LABELS: Record<VerificationRejectionReason, string> = {
  UNREADABLE: 'pièce illisible',
  EXPIRED: 'pièce expirée',
  SELFIE_MISMATCH: 'le selfie ne correspond pas à la pièce',
  INCOMPLETE: 'dossier incomplet',
  DOCUMENT_NOT_ACCEPTED: 'pièce non acceptée',
  OTHER: 'autre motif',
};

interface Decision {
  applicantId: string;
  kind: VerificationKind;
  status: Exclude<VerificationStatus, 'PENDING'>;
  rejectionReason: VerificationRejectionReason | null;
  reviewerNote: string | null;
  agency: { id: string; name: string } | null;
  vehicle?: { id: string; make: string; model: string } | null;
}

export function decisionNotification(decision: Decision): NewNotification {
  const approved = decision.status === 'APPROVED';
  const base = {
    userId: decision.applicantId,
    type: approved ? ('VERIFICATION_APPROVED' as const) : ('VERIFICATION_REJECTED' as const),
  };
  const refusal = () => {
    const reason = REJECTION_REASON_LABELS[decision.rejectionReason ?? 'OTHER'];
    const note = decision.reviewerNote ? ` « ${decision.reviewerNote} »` : '';
    return `Motif : ${reason}.${note}`;
  };

  if (decision.kind === 'AGENCY' && decision.agency) {
    const link = `/compte/agences/${decision.agency.id}#verification`;
    return approved
      ? {
          ...base,
          link,
          title: 'Agence vérifiée',
          body: `L’agence « ${decision.agency.name} » est vérifiée : elle pourra publier ses véhicules dès l’ouverture des annonces.`,
        }
      : {
          ...base,
          link,
          title: 'Dossier de l’agence refusé',
          body: `Le dossier de l’agence « ${decision.agency.name} » a été refusé. ${refusal()} Vous pouvez envoyer de nouveaux documents.`,
        };
  }

  if (decision.kind === 'VEHICLE' && decision.vehicle) {
    const name = `${decision.vehicle.make} ${decision.vehicle.model}`;
    const link = `/compte/vehicules/${decision.vehicle.id}`;
    return approved
      ? {
          ...base,
          link,
          title: 'Annonce publiée',
          body: `Les documents de votre ${name} ont été validés : l’annonce est en ligne.`,
        }
      : {
          ...base,
          link,
          title: 'Annonce à compléter',
          body: `Les documents de votre ${name} n’ont pas pu être validés. ${refusal()} L’annonce est revenue en brouillon : corrigez-la puis renvoyez-la.`,
        };
  }

  const identity = decision.kind === 'IDENTITY';
  const link = `/compte/verification#${identity ? 'identite' : 'permis'}`;
  if (approved) {
    return {
      ...base,
      link,
      title: identity ? 'Pièce d’identité vérifiée' : 'Permis de conduire vérifié',
      body: identity
        ? 'Votre pièce d’identité a été validée. Merci de contribuer à la confiance sur Dohoun.'
        : 'Votre permis de conduire a été validé : vous pourrez louer des véhicules sans chauffeur.',
    };
  }
  return {
    ...base,
    link,
    title: identity ? 'Pièce d’identité refusée' : 'Permis de conduire refusé',
    body: `${identity ? 'Votre pièce d’identité' : 'Votre permis de conduire'} n’a pas pu être validé${identity ? 'e' : ''}. ${refusal()} Vous pouvez envoyer une nouvelle pièce.`,
  };
}
