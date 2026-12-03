import type { Metadata } from 'next';
import { AuditLog } from './audit-log';

export const metadata: Metadata = { title: 'Journal d’audit' };

export default function AdminAuditPage() {
  return <AuditLog />;
}
