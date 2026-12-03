import type { Metadata } from 'next';
import { EmailPreferences } from './email-preferences';

export const metadata: Metadata = { title: 'Choix des e-mails' };

export default function EmailPreferencesPage() {
  return <EmailPreferences />;
}
