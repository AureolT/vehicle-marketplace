import path from 'node:path';
import type { NextConfig } from 'next';

// En-têtes de sécurité du site. La politique de contenu est posée par src/proxy.ts (src/lib/csp.ts).
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  // Les tests du navigateur compilent le site à part (.next-e2e) pour ne pas toucher au site de développement.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Image Docker (frontend/Dockerfile) : serveur autonome, avec les dépendances suivies depuis la racine
  // du dépôt pnpm.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.join(import.meta.dirname, '..') }
    : {}),
  // Suivi des erreurs (src/instrumentation.ts) : chargé tel quel par Node, pas regroupé par Turbopack.
  serverExternalPackages: ['@sentry/node'],
  poweredByHeader: false,
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // Le navigateur ne parle qu'au site : le cookie de session reste sur une seule origine.
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_URL ?? 'http://localhost:4000'}/api/:path*`,
      },
    ];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
