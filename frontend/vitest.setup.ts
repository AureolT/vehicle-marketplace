import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetNavigation } from './src/test/navigation';

// Les fichiers de test partagent leurs modules (isolate: false) : une seule simulation
// de next/navigation, réinitialisée après chaque test, évite qu'un module garde celle d'un autre fichier.
vi.mock('next/navigation', async () => (await import('./src/test/navigation')).navigationMock);

afterEach(() => {
  cleanup();
  resetNavigation();
});
