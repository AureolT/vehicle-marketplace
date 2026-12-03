import type { Metadata } from 'next';
import { OwnerCancel } from './owner-cancel';

export const metadata: Metadata = { title: 'Annuler une réservation' };

export default function OwnerCancelPage() {
  return <OwnerCancel />;
}
