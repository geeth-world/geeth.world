import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FREE_PLAN, LINKS, SITE } from './site';

interface Item { title: string; text: string }

const BENEFITS: readonly Item[] = [
  { title: 'One sign-in for every app', text: 'People sign in once and open all of their company\'s apps: your own web, mobile, desktop and TV apps, and SaaS tools such as AWS and Microsoft 365. Signing out ends the session everywhere.' },
  { title: 'Access you decide', text: 'Every app has its own roles and permissions. Add groups and licences, and say who may open an app, from which networks and how often they must sign in again.' },
  { title: 'Security you can set per project', text: 'Choose the sign-in methods, two-step verification and password rules for each project, and see every admin change in an audit log.' },
  { title: 'Made for developers', text: 'Standard OpenID Connect, OAuth 2.1 and SAML, with runnable examples to copy. Provisioning with SCIM, and API keys for your own tools.' },
];

const APP_TYPES: readonly string[] = ['Web apps', 'Single-page apps', 'Mobile apps', 'Desktop apps', 'TV and command-line apps', 'Backends: APIs and microservices', 'SaaS apps from the catalogue, such as AWS and Microsoft 365'];

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hero" aria-labelledby="hero-title">
      <p class="eyebrow">Single sign-on and access management</p>
      <h1 id="hero-title">One sign-in for every app your company runs.</h1>
      <p class="lead">geeth.world lets your people sign in once, and lets you decide who can open what: in the apps you build and in the tools you buy.</p>
      <p class="actions">
        <a class="btn primary" [href]="links.console">Get started free</a>
        <a class="btn" [href]="links.docs">Read the docs</a>
      </p>
    </section>

    <section aria-labelledby="what-title">
      <h2 id="what-title">What geeth.world is</h2>
      <p>Most companies run many apps, and each one has its own accounts and passwords. geeth.world is the one place where people sign in and where you manage their access. Your apps send people to geeth.world to sign in and get them back signed in, using open standards, so nothing is locked in.</p>
    </section>

    <section aria-labelledby="benefits-title">
      <h2 id="benefits-title">Why teams use it</h2>
      <div class="grid">
        @for (b of benefits; track b.title) {
          <article class="card">
            <h3>{{ b.title }}</h3>
            <p>{{ b.text }}</p>
          </article>
        }
      </div>
    </section>

    <section aria-labelledby="types-title">
      <h2 id="types-title">Every kind of app</h2>
      <ul class="chips">
        @for (t of appTypes; track t) { <li>{{ t }}</li> }
      </ul>
      <p><a href="/features">See all features</a></p>
    </section>

    <section class="callout" aria-labelledby="honest-title">
      <h2 id="honest-title">Straight about where we are</h2>
      <p>A SOC 2 audit is in preparation. We do not hold a SOC 2 report or any other certification yet. Read what we can share today in the <a [href]="links.trust">trust center</a>.</p>
    </section>
  `,
})
export class HomePage {
  protected readonly links = LINKS;
  protected readonly benefits = BENEFITS;
  protected readonly appTypes = APP_TYPES;
}

const FEATURES: readonly Item[] = [
  { title: 'Sign-in methods and two-step verification', text: 'Passwords, passkeys, authenticator-app codes and phone approval. Choose per app which methods are accepted and whether two-step verification is required, always inside the project\'s policy.' },
  { title: 'Passkeys', text: 'Sign in with a fingerprint, face or device PIN instead of a password. Passkeys work on every geeth.world address, so one passkey covers the sign-in pages and the admin console.' },
  { title: 'One sign-in for 1,000+ apps', text: 'A project can hold more than a thousand apps, all on one session. That includes AWS and Microsoft 365 through SAML, plus a catalogue of other SaaS apps. Each app can have its own stricter access policy.' },
  { title: 'Permissions, roles, groups and licences', text: 'Per-app roles and permissions, groups of people, and licences with plans and seats, so you can say who has what in every app from one console.' },
  { title: 'Security policy and password strategies', text: 'Set rules per project: which sign-in methods are allowed, how strong passwords must be, and how long a session may last. Apps can only be stricter, never looser.' },
  { title: 'SCIM provisioning', text: 'Create, update and remove accounts from your HR system or directory with SCIM 2.0, so access follows the people who join and leave.' },
  { title: 'Google and Microsoft sign-in', text: 'Let people continue with their Google or Microsoft account, and connect other identity providers, while you keep control of access in one place.' },
  { title: 'Mobile, desktop and TV apps', text: 'Native apps sign in with the browser, and TVs and command-line tools use a short code shown on the screen, entered on a phone or laptop.' },
  { title: 'API keys and machine-to-machine', text: 'Backends and scripts get tokens of their own with client credentials, and your tools can manage a project through API keys.' },
  { title: 'Security scan, attack simulation and vulnerability tracking', text: 'Check a project\'s settings, probe the sites you verify you own, run opt-in attack simulations against your own apps, run it from CI after a deploy, and track every finding until it is fixed.' },
  { title: 'Plug-and-play SDKs', text: 'A Node package that signs people in on your backend, keeping tokens off the browser, and an Angular package that asks it who is signed in. Or use any standard OpenID Connect library: runnable examples cover Angular, Express, Node, command-line and API apps.' },
];

@Component({
  selector: 'app-features',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-head" aria-labelledby="features-title">
      <h1 id="features-title">Features</h1>
      <p class="lead">Everything you need to sign people in and manage what they can open.</p>
    </section>
    <section aria-label="Feature list">
      <div class="grid">
        @for (f of features; track f.title) {
          <article class="card">
            <h2>{{ f.title }}</h2>
            <p>{{ f.text }}</p>
          </article>
        }
      </div>
    </section>
    <p class="actions">
      <a class="btn primary" [href]="links.console">Get started free</a>
      <a class="btn" [href]="links.guides">Read the guides</a>
    </p>
  `,
})
export class FeaturesPage {
  protected readonly features = FEATURES;
  protected readonly links = LINKS;
}

@Component({
  selector: 'app-pricing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-head" aria-labelledby="pricing-title">
      <h1 id="pricing-title">Pricing</h1>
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
        <p class="muted">A monthly active user is a person who signed in to one of your apps in a calendar month, counted once. Going over the user limit shows a warning; sign-in is never blocked because of a plan.</p>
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
        <p><a class="btn" href="/contact">Contact us</a></p>
      </article>
    </div>
  `,
})
export class PricingPage {
  protected readonly free = FREE_PLAN;
  protected readonly users = FREE_PLAN.monthlyActiveUsers.toLocaleString('en-US');
  protected readonly links = LINKS;
}

@Component({
  selector: 'app-security',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-head" aria-labelledby="security-title">
      <h1 id="security-title">Security</h1>
      <p class="lead">A sign-in service is only worth using if you can trust it. Here is where we stand, without gloss.</p>
    </section>
    <section class="callout" aria-labelledby="status-title">
      <h2 id="status-title">Compliance status</h2>
      <p><strong>SOC 2 audit in preparation.</strong> Geeth LLC does not hold a SOC 2 report or any other certification today. See <a [href]="links.compliance">compliance</a> and how to <a [href]="links.soc2">request the report</a> once there is one.</p>
    </section>
    <section aria-labelledby="today-title">
      <h2 id="today-title">What we do today</h2>
      <ul class="ticks">
        <li>Passwords are stored with Argon2id, and passkeys and two-step verification are supported.</li>
        <li>Every admin change, and every look at a person's details, is recorded in the project's audit log.</li>
        <li>Geeth LLC staff have no standing access to a project's data. They ask for time-limited access, which the project sees in its audit log.</li>
        <li>Each project's security policy is set by its admins, and a built-in scan checks it.</li>
      </ul>
      <p>The details, including what is not done yet, are in the <a [href]="links.trust">trust center</a>.</p>
    </section>
    <section aria-labelledby="report-title">
      <h2 id="report-title">Found a problem?</h2>
      <p>Please tell us. Our <a [href]="links.disclosure">responsible disclosure page</a> says how.</p>
    </section>
  `,
})
export class SecurityPage {
  protected readonly links = LINKS;
}

@Component({
  selector: 'app-contact',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-head" aria-labelledby="contact-title">
      <h1 id="contact-title">Contact</h1>
      <p class="lead">Questions about plans, or about how geeth.world would fit your apps? Write to us.</p>
    </section>
    <section aria-label="How to reach us">
      <p><a class="btn primary" [href]="mailto">Email {{ email }}</a></p>
      <p class="muted">There is no contact form: the button opens your own mail program. For product how-tos start with the <a [href]="links.guides">guides</a>. To report a security problem, use the <a [href]="links.disclosure">responsible disclosure page</a>.</p>
    </section>
  `,
})
export class ContactPage {
  protected readonly email = SITE.contactEmail;
  protected readonly mailto = `mailto:${SITE.contactEmail}`;
  protected readonly links = LINKS;
}

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page-head" aria-labelledby="nf-title">
      <h1 id="nf-title">Page not found</h1>
      <p class="lead">There is no page at this address.</p>
      <p class="actions"><a class="btn primary" href="/">Go to the home page</a></p>
    </section>
  `,
})
export class NotFoundPage {}
