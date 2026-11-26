import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';

export function renderWithToasts(ui: ReactNode) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}
