import type { Metadata } from 'next';
import { InvitationManager } from './invitation-manager';

export const metadata: Metadata = { title: 'Invitations' };

export default function AdminInvitationsPage() {
  return <InvitationManager />;
}
