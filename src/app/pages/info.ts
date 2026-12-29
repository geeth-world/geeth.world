import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { about, crumbs, SUFFIX } from '../about.ts';
import { FREE_PLAN, LINKS, SITE } from '../site.ts';

@Component({
  selector: 'gw-pricing',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <h1>Pricing</h1>
      <p class="lead">Free to start. Paid plans are set up with you: there is no price list yet, and we will not guess one here.</p>
    </section>
    <div class="grid two">
      <article class="card">
        <h2>Free</h2>
        <p class="price">Free to start</p>
        <ul class="ticks">
          <li>Up to {{ free.projects }} projects</li>
          <li>Up to {{ free.appsPerProject }} apps in each project</li>
          <li>Up to {{ users }} monthly active users across your projects</li>
        </ul>
        <p class="muted">A monthly active user is a person who signed in to one of your apps in a calendar month, counted once.
          Going over the user limit shows a warning; sign-in is never blocked because of a plan.</p>
        <p><a class="btn primary" [href]="links.console">Get started free</a></p>
      </article>
      <article class="card">
        <h2>Larger plans</h2>
        <p class="price">Contact us</p>
        <ul class="ticks">
          <li>More projects, more apps and more users</li>
          <li>Limits and price agreed with you</li>
        </ul>
        <p class="muted">Plans are assigned by Geeth LLC staff to your account, and the limits you have are always shown in the console.</p>
        <p><a class="btn" routerLink="/contact">Contact us</a></p>
      </article>
    </div>
  `,
})
export class Pricing {
  protected readonly free = FREE_PLAN;
  protected readonly users = FREE_PLAN.monthlyActiveUsers.toLocaleString('en-US');
  protected readonly links = LINKS;

  constructor() {
    about(`Pricing${SUFFIX}`, 'Start free with three projects, ten apps per project and 1,000 monthly active users. Need more? Contact us.', { ld: [crumbs(['Pricing', '/pricing'])] });
  }
}

@Component({
  selector: 'gw-security',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <h1>Security</h1>
      <p class="lead">A sign-in service is only worth using if you can trust it. Here is where we stand, without gloss.</p>
    </section>
    <section class="callout" aria-labelledby="status">
      <h2 id="status">Compliance status</h2>
      <p><strong>SOC 2 audit in preparation.</strong> Geeth LLC does not hold a SOC 2 report or any other certification today.
        See <a routerLink="/trust/compliance">compliance</a> and how to <a routerLink="/trust/soc2-report">request the report</a>
        once there is one.</p>
    </section>
    <section aria-labelledby="today">
      <h2 id="today">What we do today</h2>
      <ul class="ticks">
        <li>Passwords are stored with Argon2id, and passkeys and two-step verification are supported.</li>
        <li>Every admin change, and every look at a person's details, is recorded in the project's audit log.</li>
        <li>Geeth LLC staff have no standing access to a project's data. They ask for time-limited access, which the project sees in its audit log.</li>
        <li>App servers start only with a start key, can be stopped from the console at once, and shut themselves down when their credential ends.</li>
        <li>When geeth.world cannot be reached, apps answer "try again". They never let anyone in unchecked.</li>
        <li>Each project's security policy is set by its admins, and a built-in scan checks it.</li>
      </ul>
      <p>The details, including what is not done yet, are in the <a routerLink="/trust/security-overview">security overview</a>
        and the rest of the <a routerLink="/trust">trust center</a>.</p>
    </section>
    <section aria-labelledby="report">
      <h2 id="report">Found a problem?</h2>
      <p>Please tell us. Our <a routerLink="/trust/responsible-disclosure">responsible disclosure page</a> says how.</p>
    </section>
  `,
})
export class Security {
  constructor() {
    about(`Security${SUFFIX}`, 'How geeth.world approaches security, what we do today, and where we are with SOC 2 (audit in preparation, no certification yet).', { ld: [crumbs(['Security', '/security'])] });
  }
}

@Component({
  selector: 'gw-contact',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <h1>Contact</h1>
      <p class="lead">Questions about plans, or about how geeth.world would fit your apps? Write to us.</p>
    </section>
    <section aria-label="How to reach us">
      <p><a class="btn primary" [href]="mailto">Email {{ email }}</a></p>
      <p class="muted">There is no contact form: the button opens your own mail program. For how-tos, start with the
        <a routerLink="/guides">guides</a>. To report a security problem, use the
        <a routerLink="/trust/responsible-disclosure">responsible disclosure page</a>.</p>
    </section>
  `,
})
export class Contact {
  protected readonly email = SITE.contactEmail;
  protected readonly mailto = `mailto:${SITE.contactEmail}`;

  constructor() {
    about(`Contact${SUFFIX}`, 'Talk to Geeth LLC about geeth.world: plans, questions and security reports.', { ld: [crumbs(['Contact', '/contact'])] });
  }
}

@Component({
  selector: 'gw-missing',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <h1>Page not found</h1>
      <p class="lead">There is no page at this address. The <a routerLink="/guides">guides</a> and the
        <a routerLink="/features">features</a> are still where they were.</p>
      <p class="actions"><a class="btn primary" routerLink="/">Go to the home page</a></p>
    </section>
  `,
})
export class Missing {
  constructor() {
    about(`Page not found${SUFFIX}`, 'This page does not exist on geeth.world.', { hidden: true });
  }
}
