'use client';

import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { cx } from '@/lib/cx';

type ToastTone = 'success' | 'info';

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

export const TOAST_DURATION_MS = 5000;

const ToastContext = createContext<((message: string, tone?: ToastTone) => void) | null>(null);

const tones: Record<ToastTone, string> = {
  success: 'bg-success-subtle text-success',
  info: 'bg-info-subtle text-info',
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = ++nextId.current;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      setTimeout(() => dismiss(id), TOAST_DURATION_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cx(
              'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md border border-default px-4 py-3 shadow-lg',
              tones[toast.tone],
            )}
          >
            <p className="flex-1 text-small font-medium">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Fermer la notification"
              className="rounded-sm px-1 opacity-70 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-focus"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast doit être utilisé dans ToastProvider');
  return show;
}
