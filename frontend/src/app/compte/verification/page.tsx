import type { Metadata } from 'next';
import { VerificationOverview } from './verification-overview';

export const metadata: Metadata = { title: 'Vérification de mon identité' };

export default function VerificationPage() {
  return <VerificationOverview />;
}
