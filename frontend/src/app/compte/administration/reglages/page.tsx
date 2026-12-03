import type { Metadata } from 'next';
import { SettingsList } from './settings-list';

export const metadata: Metadata = { title: 'Réglages' };

export default function AdminSettingsPage() {
  return <SettingsList />;
}
