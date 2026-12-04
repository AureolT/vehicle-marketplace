// Budgets du site sur mobile (documentation/PERFORMANCES.md) : Lighthouse, profil mobile par défaut
// (téléphone moyen, 4G lente, processeur ralenti), sur l'accueil, la recherche et une fiche.
//   pnpm --filter e2e lighthouse https://recette.exemple.bj
// Échoue si le score de performance est sous 90 ou si la page s'affiche (LCP) en plus de 2,5 s.
// Le ralentissement est réellement appliqué au navigateur (`devtools`, LIGHTHOUSE_THROTTLING) :
// l'estimation de PageSpeed Insights (`simulate`) suit mal l'envoi en flux des pages et compte la photo
// de la fiche 0,7 s plus tard qu'elle n'arrive.
// Chaque page est mesurée trois fois (LIGHTHOUSE_RUNS) et la mesure médiane est retenue : le temps de
// blocage varie d'une mesure à l'autre selon la charge de la machine.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BUDGET = { performance: 90, lcpMs: 2500 };
const RUNS = Number(process.env.LIGHTHOUSE_RUNS ?? 3);
const THROTTLING = process.env.LIGHTHOUSE_THROTTLING ?? 'devtools';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');

interface Report {
  categories: Record<string, { score: number | null }>;
  audits: Record<string, { numericValue?: number }>;
}

async function firstListing(): Promise<string> {
  const response = await fetch(`${base}/api/v1/listings?city=cotonou&sort=recent`);
  if (!response.ok) throw new Error(`Recherche indisponible sur ${base} (${response.status})`);
  const page = (await response.json()) as { data: { id: string }[] };
  const [first] = page.data;
  if (!first) throw new Error(`Aucune annonce à Cotonou sur ${base}`);
  return first.id;
}

function audit(url: string): Report {
  // Sous WSL, le lanceur de Chrome crée son profil sous un chemin Windows, relatif au dossier courant
  // côté Linux : il est lancé dans un dossier temporaire, retiré ensuite.
  const cwd = mkdtempSync(path.join(tmpdir(), 'lighthouse-'));
  try {
    return run(url, cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function run(url: string, cwd: string): Report {
  const output = execFileSync(
    'lighthouse',
    [
      url,
      '--output=json',
      '--output-path=stdout',
      '--quiet',
      `--throttling-method=${THROTTLING}`,
      '--only-categories=performance,accessibility,best-practices,seo',
      '--chrome-flags=--headless=new --no-sandbox',
    ],
    {
      cwd,
      env: { ...process.env, CHROME_PATH: chromium.executablePath() },
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return JSON.parse(output.toString()) as Report;
}

const pages = [
  ['Accueil', '/'],
  ['Recherche', '/recherche?ville=cotonou'],
  ['Fiche', `/vehicules/${await firstListing()}`],
] as const;

let failed = false;
const score = (report: Report, name: string) =>
  Math.round((report.categories[name]?.score ?? 0) * 100);

function median(url: string): Report {
  const reports = Array.from({ length: Math.max(1, RUNS) }, () => audit(url));
  reports.sort((a, b) => score(a, 'performance') - score(b, 'performance'));
  return reports[Math.floor(reports.length / 2)] as Report;
}

for (const [label, path] of pages) {
  const report = median(`${base}${path}`);
  const lcp = Math.round(report.audits['largest-contentful-paint']?.numericValue ?? Infinity);
  const weightKb = Math.round((report.audits['total-byte-weight']?.numericValue ?? 0) / 1024);
  const performance = score(report, 'performance');
  const ok = performance >= BUDGET.performance && lcp <= BUDGET.lcpMs;
  failed ||= !ok;
  const ms = (id: string) => Math.round(report.audits[id]?.numericValue ?? 0);
  console.log(
    `${ok ? '✓' : '✗'} ${label.padEnd(10)} performance ${performance}, accessibilité ${score(report, 'accessibility')}, ` +
      `bonnes pratiques ${score(report, 'best-practices')}, SEO ${score(report, 'seo')} · ` +
      `LCP ${(lcp / 1000).toFixed(2)} s · ${weightKb} Ko\n` +
      `  FCP ${ms('first-contentful-paint')} ms, indice de vitesse ${ms('speed-index')} ms, ` +
      `blocage ${ms('total-blocking-time')} ms, décalages ${(report.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(3)}`,
  );
}
if (failed) {
  console.error(
    `Budget dépassé : performance ${BUDGET.performance} au moins, LCP ${BUDGET.lcpMs / 1000} s au plus.`,
  );
  process.exit(1);
}
