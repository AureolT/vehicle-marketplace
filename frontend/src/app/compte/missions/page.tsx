import type { Metadata } from 'next';
import { MissionsList } from './missions-list';

export const metadata: Metadata = { title: 'Mes missions' };

export default function MissionsPage() {
  return <MissionsList />;
}
