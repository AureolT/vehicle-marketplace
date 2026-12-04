import { connection } from 'next/server';
import { indexingAllowed, robotsTxt } from '@/lib/indexing';

// Lu à chaque requête, et non à la compilation : la même image sert la bêta puis l'ouverture.
export async function GET() {
  await connection();
  return new Response(robotsTxt(indexingAllowed(process.env.ALLOW_INDEXING)), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
