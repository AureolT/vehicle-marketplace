import { type Invitation, invitationStatusLabels } from '@/lib/admin';
import { StatusBadge } from '../status-badge';

export function InvitationStatus({ status }: { status: Invitation['status'] }) {
  return (
    <StatusBadge tone={status === 'ACTIVE' ? 'success' : 'neutral'}>
      {invitationStatusLabels[status]}
    </StatusBadge>
  );
}
