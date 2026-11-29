import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type PersonStatus = Schemas['PersonVerificationStatus'];
export type MyVerification = Schemas['MyVerification'];
export type IdentityDocumentType = Schemas['SubmitIdentityVerification']['documentType'];
export type LicenseDocumentType = Schemas['SubmitDriverLicenseVerification']['documentType'];
export type DocumentRole = Schemas['VerificationRequest']['documents'][number]['role'];

export interface SlotRule {
  role: DocumentRole;
  label: string;
  hint: string;
  optional?: boolean;
}

const SELFIE: SlotRule = {
  role: 'SELFIE',
  label: 'Selfie',
  hint: 'Votre visage de face, bien éclairé, sans lunettes de soleil ni casquette.',
};
const cardSides = (name: string): SlotRule[] => [
  { role: 'FRONT', label: 'Recto', hint: `Face avant de votre ${name}, entière et lisible.` },
  { role: 'BACK', label: 'Verso', hint: `Face arrière de votre ${name}.` },
];

// Mêmes pièces que celles exigées par l'API (voir documentation/VERIFICATION.md).
export const IDENTITY_SLOTS: Record<IdentityDocumentType, SlotRule[]> = {
  NATIONAL_ID_CARD: [...cardSides('carte d’identité'), SELFIE],
  CIP: [...cardSides('CIP'), SELFIE],
  PASSPORT: [
    {
      role: 'FRONT',
      label: 'Page photo',
      hint: 'La page avec votre photo et la bande de caractères en bas.',
    },
    SELFIE,
  ],
};

export const LICENSE_SLOTS: Record<LicenseDocumentType, SlotRule[]> = {
  BENIN_DRIVER_LICENSE: cardSides('permis'),
  INTERNATIONAL_DRIVER_LICENSE: [
    {
      role: 'FRONT',
      label: 'Page principale',
      hint: 'La page avec votre photo et vos catégories.',
    },
    { role: 'BACK', label: 'Autre page', hint: 'Si votre permis en comporte une.', optional: true },
  ],
};

export const canSubmit = (status: PersonStatus['status']) =>
  status === 'NONE' || status === 'REJECTED' || status === 'EXPIRED';
