import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Les tests du navigateur compilent le site à part (.next-e2e) pour ne pas toucher au site de développement.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  agentRules: false,
  cacheComponents: true,
  partialPrefetching: true,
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
