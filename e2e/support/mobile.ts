import { type Browser, devices, expect, type Page } from '@playwright/test';
import { newVisitorPage } from './fixtures.ts';

const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
export const phone = pixel;

// Poids maximal d'une première visite sur téléphone, photos à part (≈ 180 Ko mesurés à la phase 4).
export const PAGE_BUDGET_KB = 300;

export async function expectNoSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `défilement horizontal sur ${page.url()}`).toBeLessThanOrEqual(0);
}

// Première visite sans cache : poids transféré hors photos, et photos d'annonce demandées.
export async function firstVisit(browser: Browser, url: string) {
  const page = await newVisitorPage(browser, phone);
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  const result = await page.evaluate(() => {
    const entries = [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ] as PerformanceResourceTiming[];
    const isPhoto = (entry: PerformanceResourceTiming) => entry.name.includes('/vehicle-photos/');
    const bytes = entries
      .filter((entry) => !isPhoto(entry))
      .reduce((sum, entry) => sum + entry.transferSize, 0);
    const photos = entries.filter(isPhoto).map((entry) => new URL(entry.name));
    return {
      pageKb: Math.round(bytes / 1024),
      thumbnails: photos.filter((photo) => photo.searchParams.get('taille') === 'miniature').length,
      fullPhotos: photos.filter((photo) => !photo.searchParams.has('taille')).length,
    };
  });
  await page.context().close();
  return result;
}
