/**
 * A stand-in for the auth server behind a stubbed fetch (vi.stubGlobal, undone after each test by
 * src/test-setup.ts). Routes are keyed "METHOD /path" (no query string); each answers with a
 * Reply, a function returning one (or a promise of one, to hold a request open), or a list of
 * replies used in turn (the last one repeats).
 */
import { vi } from 'vitest';

/** API_ORIGIN in the development build configuration, which `ng test` uses. */
export const API_ORIGIN = 'http://localhost:7001';

export interface Reply {
  status: number;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as-is instead of JSON, e.g. a proxy's HTML error page. */
  text?: string;
}

export interface SentRequest {
  method: string;
  /** Path with the query string, e.g. "/login/transaction?tx=abc". */
  path: string;
  url: string;
  /** The parsed JSON body of a POST, or undefined. */
  body: Record<string, unknown> | undefined;
  init: RequestInit;
}

type Route = Reply | ((request: SentRequest) => Reply | Promise<Reply>);

export const ok = (body: unknown = {}): Reply => ({ status: 200, body });
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { error, ...extra } });

/** A route that fails the way fetch does when the network is down. */
export const offline = (): never => {
  throw new TypeError('Failed to fetch');
};

/** A reply that waits until `release` is called: for looking at the page while a request is in flight. */
export function held(reply: Reply): { route: () => Promise<Reply>; release: () => void } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { route: async () => (await gate, reply), release };
}

export function fakeApi(routes: Record<string, Route | Route[]> = {}) {
  const requests: SentRequest[] = [];
  /** Requests no route answered; they get a 500 so the page shows an error. */
  const unmatched: string[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const request: SentRequest = {
      method,
      path: url.pathname + url.search,
      url: url.toString(),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined,
      init,
    };
    requests.push(request);
    const key = `${method} ${url.pathname}`;
    const entry = routes[key];
    const route = Array.isArray(entry) ? (entry.length > 1 ? entry.shift() : entry[0]) : entry;
    if (!route) {
      unmatched.push(key);
      return new Response(JSON.stringify({ error: 'no_route' }), { status: 500 });
    }
    const reply = typeof route === 'function' ? await route(request) : route;
    return new Response(reply.text ?? JSON.stringify(reply.body ?? {}), {
      status: reply.status,
      headers: { 'Content-Type': reply.text === undefined ? 'application/json' : 'text/html' },
    });
  });
  vi.stubGlobal('fetch', fetch);

  return {
    fetch,
    requests,
    unmatched,
    /** Adds or replaces a route mid-test. */
    on(key: string, route: Route | Route[]) {
      routes[key] = route;
    },
    /** The requests sent to one route ("POST /login/password"). */
    sent(key: string): SentRequest[] {
      return requests.filter((r) => `${r.method} ${new URL(r.url).pathname}` === key);
    },
  };
}
