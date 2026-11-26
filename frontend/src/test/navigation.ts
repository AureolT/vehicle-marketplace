import { vi } from 'vitest';

export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() };

export const navigation = {
  pathname: '/',
  params: {} as Record<string, string>,
  search: new URLSearchParams(),
};

export function resetNavigation(): void {
  Object.values(router).forEach((fn) => fn.mockReset());
  navigation.pathname = '/';
  navigation.params = {};
  navigation.search = new URLSearchParams();
}

export const navigationMock = {
  useRouter: () => router,
  usePathname: () => navigation.pathname,
  useParams: () => navigation.params,
  useSearchParams: () => navigation.search,
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
};
