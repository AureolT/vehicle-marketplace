import type { Metadata } from 'next';
import { Dashboard } from './dashboard';

export const metadata: Metadata = { title: 'Administration' };

export default function AdministrationPage() {
  return <Dashboard />;
}
