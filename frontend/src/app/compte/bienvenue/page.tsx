import type { Metadata } from 'next';
import { Welcome } from './welcome';

export const metadata: Metadata = { title: 'Bienvenue' };

export default function WelcomePage() {
  return <Welcome />;
}
