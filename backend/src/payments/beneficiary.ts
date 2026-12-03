import type { Prisma } from '../generated/prisma/client.js';

// Bénéficiaire d'un versement : le propriétaire particulier, ou l'agence (CU-PAI-03).
export type Beneficiary =
  { ownerUserId: string; agencyId: null } | { ownerUserId: null; agencyId: string };

export function beneficiaryOf(booking: {
  ownerUserId: string | null;
  agencyId: string | null;
}): Beneficiary {
  return booking.agencyId
    ? { ownerUserId: null, agencyId: booking.agencyId }
    : { ownerUserId: booking.ownerUserId!, agencyId: null };
}

// Seul le titulaire voit le compte de versement et les versements : le propriétaire particulier, ou le
// titulaire de l'agence (jamais les gérants ni les chauffeurs).
export async function beneficiaryHolders(
  tx: Prisma.TransactionClient,
  beneficiary: { ownerUserId: string | null; agencyId: string | null },
): Promise<string[]> {
  if (beneficiary.ownerUserId) return [beneficiary.ownerUserId];
  const holders = await tx.agencyMember.findMany({
    where: { agencyId: beneficiary.agencyId!, role: 'OWNER' },
    select: { userId: true },
  });
  return holders.map(({ userId }) => userId);
}

export const payoutsLink = (beneficiary: { agencyId: string | null }) =>
  beneficiary.agencyId ? `/compte/versements?agence=${beneficiary.agencyId}` : '/compte/versements';

export function activeAccount(
  tx: Prisma.TransactionClient,
  beneficiary: { ownerUserId: string | null; agencyId: string | null },
) {
  return tx.payoutAccount.findFirst({
    where: beneficiary.agencyId
      ? { agencyId: beneficiary.agencyId, replacedAt: null }
      : { ownerUserId: beneficiary.ownerUserId!, replacedAt: null },
  });
}

// Verrou du bénéficiaire : la dette retenue et le compte de versement changent un à la fois.
export async function lockBeneficiary(
  tx: Prisma.TransactionClient,
  beneficiary: { ownerUserId: string | null; agencyId: string | null },
): Promise<void> {
  if (beneficiary.agencyId) {
    await tx.$queryRaw`SELECT id FROM agencies WHERE id = ${beneficiary.agencyId}::uuid FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${beneficiary.ownerUserId}::uuid FOR UPDATE`;
  }
}
