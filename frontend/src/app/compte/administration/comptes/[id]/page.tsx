import type { Metadata } from 'next';
import { AccountDetail } from './account-detail';

export const metadata: Metadata = { title: 'Fiche d’un compte' };

export default function AdminAccountPage() {
  return <AccountDetail />;
}
