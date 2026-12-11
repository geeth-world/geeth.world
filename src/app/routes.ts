export type PageId = 'home' | 'features' | 'pricing' | 'security' | 'contact' | 'not-found';

export interface Route {
  id: PageId;
  path: string;
  /** The nav label (empty: not in the nav). */
  label: string;
  title: string;
  description: string;
}

const SUFFIX = ' · geeth.world';

/** One entry per page. The title and description go to the browser through Angular's Title and Meta. */
export const ROUTES: readonly Route[] = [
  { id: 'home', path: '/', label: 'Home', title: 'geeth.world: single sign-on and access management for every app', description: 'geeth.world is single sign-on and access management for every app a company runs: one sign-in, roles and permissions, security policy and audit, free to start.' },
  { id: 'features', path: '/features', label: 'Features', title: `Features${SUFFIX}`, description: 'Sign-in methods and two-step verification, passkeys, one sign-in for 1,000+ apps including AWS and Microsoft 365, permissions, groups and licences, SCIM, security scans and more.' },
  { id: 'pricing', path: '/pricing', label: 'Pricing', title: `Pricing${SUFFIX}`, description: 'Start free with three projects, ten apps per project and 1,000 monthly active users. Need more? Contact us.' },
  { id: 'security', path: '/security', label: 'Security', title: `Security${SUFFIX}`, description: 'How geeth.world approaches security, what we do today, and where we are with SOC 2 (audit in preparation, no certification yet).' },
  { id: 'contact', path: '/contact', label: 'Contact', title: `Contact${SUFFIX}`, description: 'Talk to Geeth LLC about geeth.world: plans, questions and security reports.' },
];

export const NOT_FOUND: Route = {
  id: 'not-found', path: '', label: '', title: `Page not found${SUFFIX}`, description: 'This page does not exist on geeth.world.',
};

/** The route for a URL path ("/features/" counts as "/features"); anything else is the 404 page. */
export function resolveRoute(pathname: string): Route {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return ROUTES.find((r) => r.path === clean) ?? NOT_FOUND;
}
