/**
 * GEETH, the company behind geeth.world, and its other products. The same facts are on every GEETH website
 * (geeth.consulting, geeth.world, geethdb.com, geeth.design); keep them in step with geeth.consulting's site.ts.
 */
export const COMPANY = {
  brand: 'GEETH',
  legalName: 'Geeth Limited Liability Co.',
  founded: 2024,
  street: '3810 S Cherokee Way',
  city: 'Milwaukee',
  region: 'WI',
  postalCode: '53221',
  country: 'US',
  email: 'admin@geeth.consulting',
  phone: '+1 (269) 217-7377',
  phoneLink: 'tel:+12692177377',
  /** Where geeth.consulting can be opened today (its domain is set up later). */
  url: 'https://geeth-consulting.github.io/geeth.consulting/',
} as const;

export interface Sibling {
  id: string;
  name: string;
  /** What it is, in one sentence, as its own website says it. */
  what: string;
  /** Where it can be opened today. */
  live: string;
  /** Its own domain, once it serves the site, for search engines (sameAs). */
  domain?: string;
}

/** The GEETH products, this one included. */
export const FAMILY: Sibling[] = [
  {
    id: 'geeth-consulting',
    name: 'GEETH Consulting',
    what: 'Business and technology consulting from Milwaukee, Wisconsin: GEETH connects businesses with experienced professionals and delivers technology solutions, from recruitment to software engineering.',
    live: 'https://geeth-consulting.github.io/geeth.consulting/',
    domain: 'https://geeth.consulting',
  },
  {
    id: 'geeth-world',
    name: 'geeth.world',
    what: 'Single sign-on and access management for every app: passkeys, roles and licences, app protection, shared links, email and payments.',
    live: 'https://geeth.world',
    domain: 'https://geeth.world',
  },
  {
    id: 'geethdb',
    name: 'geethdb',
    what: 'One database for every way you ask: SQL, document queries, big jobs and searches from the same data, in a single program for Windows, Linux and Mac.',
    live: 'https://geethdb.github.io/geethdb.com/',
    domain: 'https://geethdb.com',
  },
  {
    id: 'geeth-design',
    name: 'Geeth Design',
    what: 'A design studio in the browser: posters, documents, presentations, websites, games and precise CAD drawings on one canvas, with an AI partner and live teamwork.',
    live: 'https://geeth-design.github.io/geeth.design/',
    // geeth.design itself opens the studio app (studio.geeth.design), not this website.
  },
];

/** schema.org Organization for GEETH, with every product as a brand and every site as sameAs. */
export const ORGANIZATION = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: COMPANY.brand,
  legalName: COMPANY.legalName,
  url: COMPANY.url,
  foundingDate: String(COMPANY.founded),
  email: COMPANY.email,
  telephone: COMPANY.phone,
  address: { '@type': 'PostalAddress', streetAddress: COMPANY.street, addressLocality: COMPANY.city, addressRegion: COMPANY.region, postalCode: COMPANY.postalCode, addressCountry: COMPANY.country },
  sameAs: [...new Set(FAMILY.flatMap((one) => [one.live, ...(one.domain ? [one.domain] : [])]))],
  brand: FAMILY.map((one) => ({ '@type': 'Brand', name: one.name, url: one.live, description: one.what })),
};
