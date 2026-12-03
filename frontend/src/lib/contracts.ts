import type { components } from '@/lib/api/schema';

export type Contract = components['schemas']['Contract'];

export const contractPdfUrl = (bookingId: string) => `/api/v1/bookings/${bookingId}/contract/pdf`;

// Nom de la partie qui loue le véhicule : le propriétaire, ou l'agence.
export const contractOwnerName = (contract: Contract) =>
  contract.owner.kind === 'AGENCY'
    ? contract.owner.name
    : `${contract.owner.firstName} ${contract.owner.lastName}`;

// Où lire le contrat, selon la place du compte dans la réservation.
export type ContractAudience = 'renter' | 'manager' | 'driver';

export const contractPageOf = (bookingId: string, audience: ContractAudience) =>
  ({
    renter: `/compte/reservations/${bookingId}/contrat`,
    manager: `/compte/demandes/${bookingId}/contrat`,
    driver: `/compte/missions/${bookingId}/contrat`,
  })[audience];

export const bookingPageOf = (bookingId: string, audience: ContractAudience) =>
  ({
    renter: `/compte/reservations/${bookingId}`,
    manager: `/compte/demandes/${bookingId}`,
    driver: `/compte/missions/${bookingId}`,
  })[audience];
