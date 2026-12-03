import type { Metadata } from 'next';
import { PayoutsPage } from './payouts-page';

export const metadata: Metadata = { title: 'Versements' };

export default function Page() {
  return <PayoutsPage />;
}
