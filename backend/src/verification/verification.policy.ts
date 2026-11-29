import type {
  FilePurpose,
  VerificationDocumentRole,
  VerificationDocumentType,
  VerificationKind,
} from '../generated/prisma/client.js';

type DocumentKey = VerificationDocumentType | 'AGENCY' | 'VEHICLE';

interface DocumentRules {
  kind: VerificationKind;
  required: VerificationDocumentRole[];
  optional: VerificationDocumentRole[];
}

// Pièces attendues selon le document : une carte (identité, CIP, permis béninois) a un recto et un
// verso ; la page photo suffit pour un passeport ; le verso d'un permis international est facultatif.
export const DOCUMENT_RULES: Record<DocumentKey, DocumentRules> = {
  NATIONAL_ID_CARD: { kind: 'IDENTITY', required: ['FRONT', 'BACK', 'SELFIE'], optional: [] },
  CIP: { kind: 'IDENTITY', required: ['FRONT', 'BACK', 'SELFIE'], optional: [] },
  PASSPORT: { kind: 'IDENTITY', required: ['FRONT', 'SELFIE'], optional: [] },
  BENIN_DRIVER_LICENSE: { kind: 'DRIVER_LICENSE', required: ['FRONT', 'BACK'], optional: [] },
  INTERNATIONAL_DRIVER_LICENSE: { kind: 'DRIVER_LICENSE', required: ['FRONT'], optional: ['BACK'] },
  AGENCY: { kind: 'AGENCY', required: ['RCCM', 'IFU'], optional: [] },
  // Procuration : quand la carte grise est au nom d'une autre personne que le propriétaire.
  VEHICLE: {
    kind: 'VEHICLE',
    required: ['REGISTRATION_CERTIFICATE', 'INSURANCE', 'TECHNICAL_INSPECTION'],
    optional: ['POWER_OF_ATTORNEY'],
  },
};

export function expectedFilePurpose(
  kind: VerificationKind,
  role: VerificationDocumentRole,
): FilePurpose {
  if (role === 'SELFIE') return 'SELFIE';
  if (kind === 'AGENCY') return 'AGENCY_DOCUMENT';
  if (kind === 'VEHICLE') return 'VEHICLE_DOCUMENT';
  return kind === 'IDENTITY' ? 'IDENTITY_DOCUMENT' : 'DRIVER_LICENSE';
}

export function documentProblem(
  key: DocumentKey,
  roles: VerificationDocumentRole[],
): string | null {
  const rules = DOCUMENT_RULES[key];
  if (new Set(roles).size !== roles.length) return 'une même pièce est fournie deux fois';
  const unexpected = roles.find(
    (role) => !rules.required.includes(role) && !rules.optional.includes(role),
  );
  if (unexpected) return `pièce non attendue : ${unexpected}`;
  const missing = rules.required.filter((role) => !roles.includes(role));
  if (missing.length > 0) return `pièces manquantes : ${missing.join(', ')}`;
  return null;
}
