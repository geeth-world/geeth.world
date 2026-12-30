import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { about, crumbs, SUFFIX } from '../about.ts';
import { COMPANY, FAMILY, ORGANIZATION } from '../family.ts';

/** /company: GEETH, the company behind geeth.world, and its other products. */
@Component({
  selector: 'gw-company',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <p class="eyebrow">Company</p>
      <h1>Made by {{ company.brand }}</h1>
      <p class="lead">geeth.world is made by {{ company.brand }} ({{ company.legalName }}), a business and technology company founded in
        {{ company.founded }} in {{ company.city }}, Wisconsin. We build software, and help businesses put technology to work.</p>
    </section>

    <section aria-labelledby="family">
      <h2 id="family">The {{ company.brand }} family</h2>
      <p class="lead small">Four products from one team, sharing one design system and one way of working.</p>
      <div class="family">
        @for (one of family; track one.id) {
          <a class="card link-card family-card reveal" [href]="one.live" [class.here]="one.id === 'geeth-world'">
            <h3>{{ one.name }}</h3>
            <p>{{ one.what }}</p>
            <span class="more">{{ one.id === 'geeth-world' ? 'You are here' : 'Visit' }}</span>
          </a>
        }
      </div>
    </section>

    <section class="split" aria-labelledby="how">
      <div>
        <h2 id="how">How we work</h2>
        <ul class="ticks">
          <li><strong>Written down.</strong> Every feature has a guide, and this website only claims what the guides support.</li>
          <li><strong>Secure by default.</strong> Apps fail closed when they cannot check, and nobody at {{ company.brand }} has standing access to your project.</li>
          <li><strong>Shared foundations.</strong> Our products share one design system, Geeth Theme, so what we fix once is fixed everywhere.</li>
        </ul>
      </div>
      <div class="callout">
        <h2>Talk to us</h2>
        <p>{{ company.legalName }}<br />{{ company.street }}<br />{{ company.city }}, {{ company.region }} {{ company.postalCode }}</p>
        <p><a [href]="'mailto:' + company.email">{{ company.email }}</a> · <a [href]="company.phoneLink">{{ company.phone }}</a></p>
        <p><a routerLink="/contact">Contact geeth.world</a> · <a [href]="company.url">geeth.consulting</a></p>
      </div>
    </section>
  `,
})
export class Company {
  protected readonly company = COMPANY;
  protected readonly family = FAMILY;

  constructor() {
    about(`Company${SUFFIX}`, `geeth.world is made by GEETH (${COMPANY.legalName}), founded in ${COMPANY.founded} in ${COMPANY.city}, Wisconsin, with GEETH Consulting, geethdb and Geeth Design.`, {
      ld: [crumbs(['Company', '/company']), { ...ORGANIZATION, '@type': 'Organization' }],
    });
  }
}
