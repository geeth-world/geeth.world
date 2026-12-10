import { apiCall } from './login-api';

/** An app the signed-in person may open from their account page. */
export interface LaunchableApp {
  id: string;
  name: string;
  /** Where the app starts its own sign-in (its initiate-login URI, with `iss` added). */
  launchUrl: string;
  /** The launch URL's host, shown under the name ("books.example.com"). */
  host: string;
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

/** GET /account/apps : the apps of the tenant this person may sign in to, by name. Malformed entries are left out. */
export async function myApps(tenant: string): Promise<LaunchableApp[]> {
  const body = await apiCall<{ apps?: unknown }>(`/account/apps?tenant=${encodeURIComponent(tenant)}`);
  const list = Array.isArray(body.apps) ? body.apps : [];
  return list.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const { id, name, launch_url } = entry as Record<string, unknown>;
    const url = safeLaunchUrl(launch_url);
    if (typeof id !== 'string' || typeof name !== 'string' || !name.trim() || !url) return [];
    return [{ id, name: name.trim(), launchUrl: url.toString(), host: url.host }];
  });
}
