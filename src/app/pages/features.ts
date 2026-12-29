import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { about, crumbs, SUFFIX } from '../about.ts';
import { FEATURE_GROUPS } from '../features.ts';
import { LINKS } from '../site.ts';

@Component({
  selector: 'gw-features',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <h1>Features</h1>
      <p class="lead">Everything you need to sign people in, decide what they can open, and keep your apps under control. Each
        feature links to the guide that explains it.</p>
      <nav class="jump" aria-label="Groups of features">
        @for (group of groups; track group.id) { <a routerLink="." [fragment]="group.id">{{ group.title }}</a> }
      </nav>
    </section>
    @for (group of groups; track group.id) {
      <section class="feature-group" [attr.aria-labelledby]="group.id">
        <h2 [id]="group.id">{{ group.title }}</h2>
        <p class="lead small">{{ group.lead }}</p>
        <div class="grid">
          @for (feature of group.features; track feature.title) {
            <article class="card">
              <h3>{{ feature.title }}</h3>
              <p>{{ feature.text }}</p>
              <a class="more" [routerLink]="'/' + feature.guide">Read the guide</a>
            </article>
          }
        </div>
      </section>
    }
    <p class="actions">
      <a class="btn primary" [href]="links.console">Get started free</a>
      <a class="btn" routerLink="/guides">All guides</a>
    </p>
  `,
})
export class Features {
  protected readonly groups = FEATURE_GROUPS;
  protected readonly links = LINKS;

  constructor() {
    about(`Features${SUFFIX}`, 'Passkeys and two-step verification, one sign-in for 1,000+ apps, roles, licences and resources found by themselves, start keys, live control of running apps, guests, where-and-when rules, SCIM, payments, email, security scans and more.', { ld: [crumbs(['Features', '/features'])] });
  }
}
