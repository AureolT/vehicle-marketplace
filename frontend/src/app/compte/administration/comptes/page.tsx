import type { Metadata } from 'next';
import { AccountSearch } from './account-search';

export const metadata: Metadata = { title: 'Comptes' };

export default function AdminAccountsPage() {
  return <AccountSearch />;
}
