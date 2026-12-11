import { apiCall, apiPost, LoginError } from './login-api';

/** Set per build configuration in angular.json (`define`). */
declare const API_ORIGIN: string;

/** How the app is opened: OpenID Connect, SAML, or a bookmark (a plain link, no sign-in through geeth.world). */
export type AppKind = 'oidc' | 'saml' | 'bookmark';

/** An app the signed-in person may open from their account page. */
export interface LaunchableApp {
  id: string;
  name: string;
  kind: AppKind;
  /** Where the app starts its own sign-in (its initiate-login URI with `iss`, the SAML launch, or the bookmark). */
  launchUrl: string;
  /** The launch URL's host, shown under the name ("books.example.com"). */
  host: string;
  favourite: boolean;
  /** When the person last opened it from here (ISO), or null. */
  lastUsedAt: string | null;
}

/** Which apps to list: all of them, the person's favourites, or the ones they opened lately. */
export type AppFilter = 'all' | 'favourites' | 'recent';

export interface AppsQuery {
  /** Search text (the server matches names). */
  q?: string;
  /** The `next` cursor of the previous page. */
  after?: string | null;
  filter?: AppFilter;
  /** Page size; the server's default (24) when absent. */
  limit?: number;
}

export interface AppsPage {
  apps: LaunchableApp[];
  /** Cursor for the next page, or null at the end. */
  next: string | null;
}

/** Only http(s) links reach an href: a javascript: or data: URL from a bad record is dropped. */
export function safeLaunchUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** Up to two letters for an app's tile: the first letters of its first two words. */
export function appInitials(name: string): string {
  const words = name.trim().split(/[\s._-]+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => [...w][0] ?? '');
  return letters.join('').toUpperCase() || '?';
}

const KINDS: readonly AppKind[] = ['oidc', 'saml', 'bookmark'];

/** The address of one page: only what differs from the defaults, so the first page stays `?tenant=`. */
export function appsPath(tenant: string, query: AppsQuery = {}): string {
  const params = new URLSearchParams({ tenant });
  const q = query.q?.trim();
  if (q) params.set('q', q.slice(0, 100));
  if (query.filter && query.filter !== 'all') params.set('filter', query.filter);
  if (query.after) params.set('after', query.after);
  if (query.limit) params.set('limit', String(query.limit));
  return `/account/apps?${params.toString().replace(/\+/g, '%20')}`;
}

/** GET /account/apps : one page of the apps this person may open. Malformed entries are left out. */
export async function myApps(tenant: string, query: AppsQuery = {}): Promise<AppsPage> {
  const body = await apiCall<{ apps?: unknown; next?: unknown }>(appsPath(tenant, query));
  const list = Array.isArray(body.apps) ? body.apps : [];
  const apps = list.flatMap((entry): LaunchableApp[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { id, name, kind, launch_url, favourite, last_used_at } = entry as Record<string, unknown>;
    const url = safeLaunchUrl(launch_url);
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !name.trim() || !url) return [];
    return [{
      id,
      name: name.trim(),
      kind: KINDS.includes(kind as AppKind) ? (kind as AppKind) : 'oidc',
      launchUrl: url.toString(),
      host: url.host,
      favourite: favourite === true,
      lastUsedAt: typeof last_used_at === 'string' && !Number.isNaN(Date.parse(last_used_at)) ? last_used_at : null,
    }];
  });
  const next = typeof body.next === 'string' && body.next ? body.next : null;
  return { apps, next };
}

/** POST /account/apps/favourite : stars or unstars an app; returns what the server stored. */
export async function setFavourite(tenant: string, app: string, favourite: boolean): Promise<boolean> {
  const body = await apiPost<{ favourite?: unknown }>('/account/apps/favourite', { tenant, app, favourite });
  return typeof body.favourite === 'boolean' ? body.favourite : favourite;
}

/**
 * POST /account/apps/opened : remembers the app for "Recently used". Best effort: it never fails
 * and never holds the person up for longer than `waitMs`.
 */
export async function noteOpened(tenant: string, app: string, waitMs = 300): Promise<void> {
  const sent = apiPost('/account/apps/opened', { tenant, app }).catch(() => undefined);
  await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, waitMs))]);
}

/**
 * Only a page of the auth server itself may follow a sign-out: anything else (another site, a
 * javascript: URL) is ignored and the account page shows its own signed-out state.
 */
export function safeSignOutPage(value: unknown, apiOrigin: string = API_ORIGIN): string | null {
  const url = safeLaunchUrl(value);
  return url && url.origin === new URL(apiOrigin).origin ? url.toString() : null;
}

/** The browser's navigation, as an object so tests can watch it. */
export const browser = {
  assign(url: string): void {
    window.location.assign(url);
  },
};

/**
 * POST /account/sign-out : ends this browser's session in the project. Returns the auth server's
 * "Signing you out of N apps" page to go to, or null when no app needs a step in the browser.
 */
export async function signOutOfApps(tenant: string): Promise<string | null> {
  const body = await apiPost<{ next?: unknown }>('/account/sign-out', { tenant });
  return safeSignOutPage(body.next);
}

/** The server's explanation of a refused favourite, e.g. too many favourites. */
export function favouriteError(err: unknown): string {
  if (err instanceof LoginError) {
    if (err.description) return err.description;
    if (err.data['error'] === 'too_many_favourites') return 'You have the most favourites allowed. Remove one to add another.';
    if (err.code === 'network') return "Couldn't reach the server. Check your connection and try again.";
  }
  return "Your favourite couldn't be saved. Try again.";
}
