import type { Metadata } from 'next';
import { PersonalData } from './personal-data';

export const metadata: Metadata = { title: 'Mes données' };

export default function PersonalDataPage() {
  return <PersonalData />;
}
