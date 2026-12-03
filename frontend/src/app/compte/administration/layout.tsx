import type { ReactNode } from 'react';
import { AdminNav } from './admin-nav';
import { AdminOnly } from './admin-only';

export default function AdministrationLayout({ children }: { children: ReactNode }) {
  return (
    <AdminOnly>
      <div className="flex flex-col gap-6">
        <AdminNav />
        {children}
      </div>
    </AdminOnly>
  );
}
