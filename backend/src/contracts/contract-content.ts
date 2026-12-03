import { createHash } from 'node:crypto';
import { formatFcfa } from '../bookings/booking-messages.js';
import { BOOKING_POLICY, commissionOf } from '../bookings/booking-rules.js';
import { includedKm } from '../inspections/inspection-rules.js';

// Modèle de contrat (ETATS_DES_LIEUX.md, CU-CON-01). Texte de travail, à faire relire par un juriste.
// Toute modification du texte crée une nouvelle version : une réservation garde celle de sa confirmation.
export const CONTRACT_TEMPLATE_VERSION = 1;

export interface ContractInput {
  reference: string;
  owner:
    | { kind: 'OWNER'; firstName: string; lastName: string; identityVerified: boolean }
    | {
        kind: 'AGENCY';
        name: string;
        city: string;
        verified: boolean;
        representedBy: string | null;
      };
  ownerAcceptedBy: string | null;
  renter: {
    firstName: string;
    lastName: string;
    identityVerified: boolean;
    driverLicenseVerified: boolean;
  };
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    registrationNumber: string;
    city: string;
    district: string;
  };
  startsOn: string;
  endsOn: string;
  days: number;
  withDriver: boolean;
  dailyMileageLimitKm: number | null;
  price: {
    currency: string;
    dailyPrice: number;
    baseAmount: number;
    discountPercent: number;
    discountAmount: number;
    driverAmount: number;
    totalAmount: number;
    depositAmount: number;
    commissionRateBps: number;
  };
  // Nulles dans un projet de contrat, avant le paiement.
  ownerAcceptedAt: string | null;
  renterAcceptedAt: string | null;
}

export interface ContractClause {
  id: string;
  title: string;
  text: string;
  // Clause qui parle d'argent : cachée au chauffeur, comme les montants.
  money: boolean;
}

const percent = (bps: number) =>
  `${(bps / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

export function contractClauses(input: ContractInput): ContractClause[] {
  const included = includedKm(input.days, input.dailyMileageLimitKm);
  const agency = input.owner.kind === 'AGENCY';
  const owner = agency ? 'l’agence' : 'le propriétaire';
  const ofOwner = agency ? 'de l’agence' : 'du propriétaire';
  const toOwner = agency ? 'à l’agence' : 'au propriétaire';
  return [
    {
      id: 'usage',
      title: 'Usage du véhicule',
      text: input.withDriver
        ? `Le véhicule est conduit par un chauffeur ${ofOwner}. Il reste au Bénin, sauf accord écrit ${ofOwner}.`
        : `Le locataire conduit lui-même, avec un permis valide vérifié par Dohoun ; il ne confie pas le volant à une autre personne sans accord écrit ${ofOwner}. Le véhicule reste au Bénin, sauf accord écrit.`,
      money: false,
    },
    {
      id: 'mileage-fuel',
      title: 'Kilométrage et carburant',
      text: `${
        included === null
          ? 'Kilométrage illimité.'
          : `${input.dailyMileageLimitKm} km inclus par jour, soit ${included.toLocaleString('fr-FR')} km pour la location ; un dépassement peut être retenu sur la caution à l’état des lieux de retour.`
      } Le carburant est à la charge du locataire ; le véhicule est rendu avec le niveau relevé au départ, sinon la différence peut être retenue sur la caution.`,
      money: false,
    },
    {
      id: 'inspections',
      title: 'États des lieux',
      text: 'Un état des lieux photographié est fait dans l’application à la remise et au retour du véhicule. Celui du départ, signé par les deux parties, sert de référence au retour. La location démarre à sa signature.',
      money: false,
    },
    {
      id: 'deposit',
      title: 'Caution',
      text: `Caution de ${formatFcfa(input.price.depositAmount)}, payée avec la location et conservée par Dohoun. Elle est rendue après l’état des lieux de retour, moins une retenue justifiée par le loueur et acceptée par le locataire, ou décidée par Dohoun en cas de litige. Sans réponse du locataire sous 48 h, la retenue est acceptée.`,
      money: true,
    },
    {
      id: 'cancellation',
      title: 'Annulation',
      text: `Annulation gratuite par le locataire jusqu’à ${BOOKING_POLICY.freeCancellationHours} h avant le départ ; ensuite, 50 % du prix de la location est retenu et la caution rendue. Si ${owner} annule ou ne remet pas le véhicule, le locataire est remboursé en totalité.`,
      money: true,
    },
    {
      id: 'incidents',
      title: 'Accident, vol et panne',
      text: `Tout accident, vol ou panne est signalé sans délai ${toOwner} et dans l’application. L’assurance du véhicule s’applique selon ses conditions ; le locataire répond des dégâts causés par sa faute dans la limite prévue par la loi.`,
      money: false,
    },
    {
      id: 'platform',
      title: 'Rôle de Dohoun',
      text: `Dohoun met en relation les parties, vérifie leur identité, encaisse le paiement et le conserve jusqu’au départ. Dohoun n’est pas le loueur du véhicule. Une commission de ${percent(input.price.commissionRateBps)} du prix de la location est déduite du versement ${toOwner}.`,
      money: true,
    },
  ];
}

export function buildContractContent(input: ContractInput) {
  const commissionAmount = commissionOf(input.price.totalAmount, input.price.commissionRateBps);
  return {
    templateVersion: CONTRACT_TEMPLATE_VERSION,
    reference: input.reference,
    owner: input.owner,
    renter: input.renter,
    vehicle: input.vehicle,
    period: {
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      days: input.days,
      withDriver: input.withDriver,
      dailyMileageLimitKm: input.dailyMileageLimitKm,
      includedKm: includedKm(input.days, input.dailyMileageLimitKm),
    },
    price: { ...input.price, commissionAmount },
    clauses: contractClauses(input),
    acceptances: {
      owner: { at: input.ownerAcceptedAt, by: input.ownerAcceptedBy },
      renter: { at: input.renterAcceptedAt },
    },
  };
}

export type ContractContent = ReturnType<typeof buildContractContent>;

// JSON aux clés triées : la base (jsonb) ne garde pas l'ordre des clés, l'empreinte doit en être
// indépendante.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const contractFingerprint = (content: unknown) =>
  createHash('sha256').update(canonicalJson(content)).digest('hex');
