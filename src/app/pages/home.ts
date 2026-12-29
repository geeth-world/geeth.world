import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { about } from '../about.ts';
import { Logo } from '../parts/logo.ts';
import { PRODUCTS } from '../products.ts';
import { FREE_PLAN, LINKS, SITE } from '../site.ts';

const APP_TYPES = ['Web apps', 'Single-page apps', 'Mobile apps', 'Desktop apps', 'TV and command-line apps', 'APIs and microservices', 'WebSocket servers', 'AWS, Microsoft 365 and other SaaS apps'];

@Component({
  selector: 'gw-home',
  imports: [Logo, RouterLink],
  template: `
    <section class="hero">
      <div class="hero-text">
        <p class="eyebrow">Single sign-on and access management</p>
        <h1>One sign-in for every app your company runs.</h1>
        <p class="lead">geeth.world lets your people sign in once, and lets you decide who can open what: in the apps you build and
          in the tools you buy. Your apps run only where you allow, and stop when you say so.</p>
        <p class="actions">
          <a class="btn primary" [href]="links.console">Get started free</a>
          <a class="btn" routerLink="/guides/getting-started">Read the guide</a>
        </p>
      </div>
      <div class="hero-mark" aria-hidden="true"><gw-logo [size]="220" /></div>
    </section>

    <section aria-labelledby="how">
      <h2 id="how">Three steps to a signed-in app</h2>
      <ol class="steps">
        <li>
          <h3>Register your app</h3>
          <p>In the console, add your frontend, backend and socket server. Each part gets its own name and settings.</p>
        </li>
        <li>
          <h3>Install the SDK</h3>
          <div class="code"><pre tabindex="0"><code>npm install &#64;geeth/sso-api-ts</code></pre></div>
          <div class="code"><pre tabindex="0"><code>const sso = createSso();
app.use(sso.middleware());</code></pre></div>
          <p class="note">Settings come from the environment. Sign-in, sign-out and who is signed in are ready.</p>
        </li>
        <li>
          <h3>Start it with a start key</h3>
          <p>Generate a key in the console and start your server. From then on you see it live, and you can stop it at any time.</p>
        </li>
      </ol>
      <p><a routerLink="/guides/integrating-web-apps">The whole integration, step by step</a></p>
    </section>

    <section aria-labelledby="what">
      <h2 id="what">Everything in one place</h2>
      <p class="lead small">Sign-in is where it starts. The same console and SDKs also protect the apps you run, share links you can take
        back, send email and take payments.</p>
      <div class="grid">
        @for (product of products; track product.id) {
          <a class="card link-card" [routerLink]="'/products/' + product.id">
            <h3>{{ product.name }}</h3>
            <p>{{ product.tagline }}</p>
            <span class="more">How it works</span>
          </a>
        }
      </div>
      <p><a routerLink="/features">Every feature, with its guide</a></p>
    </section>

    <section aria-labelledby="types">
      <h2 id="types">Every kind of app</h2>
      <ul class="chips">
        @for (type of appTypes; track type) { <li>{{ type }}</li> }
      </ul>
    </section>

    <section class="callout" aria-labelledby="honest">
      <h2 id="honest">Straight about where we are</h2>
      <p>A SOC 2 audit is in preparation. We do not hold a SOC 2 report or any other certification yet. Read what we can share
        today in the <a routerLink="/trust">trust center</a>.</p>
    </section>
  `,
})
export class Home {
  protected readonly links = LINKS;
  protected readonly products = PRODUCTS;
  protected readonly appTypes = APP_TYPES;

  constructor() {
    about('geeth.world: single sign-on and access management for every app', 'One sign-in for every app a company runs: roles, permissions and licences, apps that run only where you allow, security policy and audit. Free to start.', {
      ld: [
        { '@context': 'https://schema.org', '@type': 'Organization', name: SITE.owner, url: SITE.url, logo: `${SITE.url}/icon-512.png`, email: SITE.contactEmail },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: SITE.url, publisher: { '@type': 'Organization', name: SITE.owner } },
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: SITE.name,
          url: SITE.url,
          applicationCategory: 'SecurityApplication',
          operatingSystem: 'Web',
          description: 'Single sign-on and access management for every app: passkeys and MFA, roles and licences, app protection, shared links, email and payments.',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: `Free plan: ${FREE_PLAN.projects} projects, ${FREE_PLAN.appsPerProject} apps per project, ${FREE_PLAN.monthlyActiveUsers} monthly active users` },
        },
      ],
    });
  }
}
