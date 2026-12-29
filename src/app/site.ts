/**
 * The facts every page shares: addresses and names. Change the contact address here (one place).
 * Everything else on the site is written from the code and the customer guides; nothing is
 * invented (no customers, logos, quotes, numbers or certifications).
 */
export const SITE = {
  name: 'geeth.world',
  /** The website's address: canonical links, the sitemap and sharing tags use it. */
  url: 'https://geeth.world',
  owner: 'Geeth LLC',
  /** Where the Contact page sends mail. A placeholder until the real mailbox exists. */
  contactEmail: 'admin@geeth.consulting',
} as const;

/** Addresses on other sites. The docs and the trust center are part of this website (/guides and /trust). */
export const LINKS = {
  /** Start here: create an account and a first project. */
  console: 'https://admin.geeth.world',
} as const;

/** The free plan's limits, from admin-api.geeth.world/src/limits.ts (DEFAULT_PLAN_LIMITS). */
export const FREE_PLAN = { projects: 3, appsPerProject: 10, monthlyActiveUsers: 1000 } as const;
