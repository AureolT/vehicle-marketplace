import { vi } from 'vitest';

type Reply = { status: number; body?: unknown } | 'network-error';

// Une clé peut contenir « * » pour un segment variable : « GET /api/v1/agencies/*/verification ».
const matches = (pattern: string, key: string) =>
  pattern.includes('*') &&
  new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]+')}$`).test(
    key,
  );

const parseBody = (text: string) => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export function mockApi(replies: Record<string, Reply | Reply[]>) {
  const calls: { method: string; path: string; query: string; body: unknown }[] = [];
  const queues = Object.fromEntries(
    Object.entries(replies).map(([key, value]) => [
      key,
      Array.isArray(value) ? [...value] : [value],
    ]),
  );

  const fetchMock = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    const path = url.pathname;
    const key = `${request.method} ${path}`;
    calls.push({
      method: request.method,
      path,
      query: url.search,
      body: parseBody(await request.text()),
    });
    const queue =
      queues[key] ?? Object.entries(queues).find(([pattern]) => matches(pattern, key))?.[1];
    const reply = queue && (queue.length > 1 ? queue.shift() : queue[0]);
    if (!reply) throw new Error(`Appel non prévu : ${key}`);
    if (reply === 'network-error') throw new TypeError('Failed to fetch');
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}
