import type { Metadata } from 'next';
import { MoneyOverview } from './money-overview';

export const metadata: Metadata = { title: 'Argent' };

export default function AdminMoneyPage() {
  return <MoneyOverview />;
}
