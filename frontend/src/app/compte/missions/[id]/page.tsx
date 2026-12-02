import type { Metadata } from 'next';
import { MissionDetail } from './mission-detail';

export const metadata: Metadata = { title: 'Mission' };

export default function MissionPage() {
  return <MissionDetail />;
}
