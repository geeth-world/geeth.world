/**
 * The facts every page shares: addresses and names. Change the contact address here (one place).
 * Everything else on the site is written from the code and the customer guides; nothing is
 * invented (no customers, logos, quotes, numbers or certifications).
 */
export const SITE = {
  name: 'geeth.world',
  owner: 'Geeth LLC',
  /** Where the Contact page sends mail. A placeholder until the real mailbox exists. */
  contactEmail: 'hello@geeth.world',
} as const;

export const LINKS = {
  /** Start here: create an account and a first project. */
  console: 'https://admin.geeth.world',
  docs: 'https://guru.geeth.world',
  guides: 'https://guru.geeth.world/guides/',
  trust: 'https://guru.geeth.world/trust/',
  compliance: 'https://guru.geeth.world/trust/compliance',
  soc2: 'https://guru.geeth.world/trust/soc2-report',
  disclosure: 'https://guru.geeth.world/trust/responsible-disclosure',
  status: 'https://guru.geeth.world/trust/status',
} as const;

/** The free plan's limits, from admin-api.geeth.world/src/limits.ts (DEFAULT_PLAN_LIMITS). */
export const FREE_PLAN = { projects: 3, appsPerProject: 10, monthlyActiveUsers: 1000 } as const;
