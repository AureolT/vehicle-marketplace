import { type Browser, type BrowserContextOptions, test as base } from '@playwright/test';

// Chaque personne simulée se connecte depuis sa propre adresse : les limites par connexion (inscriptions,
// codes) restent actives sans que les comptes créés par toute la série ne les épuisent. L'API des tests
// fait confiance à un relais (TRUST_PROXY=1) et lit donc l'adresse dans X-Forwarded-For.
let visitors = 0;
const nextAddress = () => {
  visitors++;
  return `10.${process.pid % 250}.${Math.floor(visitors / 250) % 250}.${(visitors % 250) + 1}`;
};

export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'X-Forwarded-For': nextAddress() });
  },
});

export async function newVisitorPage(browser: Browser, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({
    ...options,
    extraHTTPHeaders: { 'X-Forwarded-For': nextAddress() },
  });
  return context.newPage();
}

export { expect } from '@playwright/test';
