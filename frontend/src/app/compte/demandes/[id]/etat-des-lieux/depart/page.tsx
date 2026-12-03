import type { Metadata } from 'next';
import { InspectionPage } from '@/components/inspections/inspection-page';

export const metadata: Metadata = { title: 'État des lieux de départ' };

export default function Page() {
  return <InspectionPage audience="manager" kind="departure" />;
}
