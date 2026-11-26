import type { Metadata } from 'next';
import { GoogleCompleteForm } from './google-complete-form';

export const metadata: Metadata = { title: 'Vérifiez votre téléphone' };

export default function GoogleCompletePage() {
  return <GoogleCompleteForm />;
}
