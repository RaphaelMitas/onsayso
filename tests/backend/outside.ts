import { vi } from 'vitest';
import { z } from 'zod';

export type OutsideCall = {
  route: string;
  query: Record<string, string>;
  headers: Headers;
  body: Record<string, unknown> | null;
};
type Answer = { status?: number; body: unknown };
type Routes = Record<string, (call: OutsideCall) => Answer>;

const sentBody = z.record(z.string(), z.unknown());

export function stubOutside(origin: string, routes: Routes) {
  const calls: OutsideCall[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const call = {
      route: `${init.method ?? 'GET'} ${url.href.split('?')[0].replace(origin, '')}`,
      query: Object.fromEntries(url.searchParams),
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? sentBody.parse(JSON.parse(init.body)) : null,
    };
    calls.push(call);
    const answer = routes[call.route]?.(call) ?? { status: 404, body: { error: { message: `No ${call.route}` } } };
    return Response.json(answer.body, { status: answer.status ?? 200 });
  });
  return { calls, to: (route: string) => calls.filter((call) => call.route === route) };
}
