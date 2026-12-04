import type { Metadata } from 'next';
import { InvitationDetailView } from './invitation-detail';

export const metadata: Metadata = { title: 'Code d’invitation' };

export default function AdminInvitationPage() {
  return <InvitationDetailView />;
}
