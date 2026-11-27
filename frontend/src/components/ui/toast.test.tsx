import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigation, router } from '@/test/navigation';
import { renderWithToasts } from '@/test/render';
import { FlashFromUrl } from './flash-from-url';
import { TOAST_DURATION_MS, useToast } from './toast';

function Trigger() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast('Agence créée.')}>
      Déclencher
    </button>
  );
}

describe('Notifications', () => {
  afterEach(() => vi.useRealTimers());

  it('annonce le message aux lecteurs d’écran, puis le retire après quelques secondes', () => {
    vi.useFakeTimers();
    renderWithToasts(<Trigger />);
    fireEvent.click(screen.getByRole('button', { name: 'Déclencher' }));

    const region = screen.getAllByRole('status').at(-1) as HTMLElement;
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveTextContent('Agence créée.');

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(screen.queryByText('Agence créée.')).toBeNull();
  });

  it('se ferme à la demande', () => {
    renderWithToasts(<Trigger />);
    fireEvent.click(screen.getByRole('button', { name: 'Déclencher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer la notification' }));
    expect(screen.queryByText('Agence créée.')).toBeNull();
  });

  it('affiche le message transmis par une redirection, puis nettoie l’adresse', () => {
    navigation.pathname = '/';
    navigation.search = new URLSearchParams('notification=connexion-google');
    renderWithToasts(<FlashFromUrl />);
    expect(screen.getByText('Vous êtes connecté avec Google.')).toBeVisible();
    expect(router.replace).toHaveBeenCalledWith('/', { scroll: false });
  });
});
