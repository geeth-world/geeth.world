import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { about } from '../about.ts';
import { POSTS } from '../blog/made/index.ts';
import { COMPANY, FAMILY, ORGANIZATION } from '../family.ts';
import { Globe } from '../parts/globe.ts';
import { Icon } from '../parts/icon.ts';
import { PRODUCTS } from '../products.ts';
import { FREE_PLAN, LINKS, SITE } from '../site.ts';

const APP_TYPES = ['Web apps', 'Single-page apps', 'Mobile apps', 'Desktop apps', 'TV and command-line apps', 'APIs and microservices', 'WebSocket servers', 'AWS, Microsoft 365 and other SaaS apps'];

@Component({
  selector: 'gw-home',
  imports: [Globe, Icon, RouterLink],
  template: `
    <!-- A tall stage with a sticky scene: scrolling turns the globe and moves the words (progress 0 to 1, as --p). -->
    <section class="hero-stage" #stage [style.--p]="progress()">
      <div class="hero-scene">
        <div class="hero-globe"><gw-globe [progress]="progress()" /></div>
        <div class="hero-text">
          <p class="eyebrow">Single sign-on and access management</p>
          <h1>One sign-in for every app your company runs.</h1>
          <p class="lead">geeth.world lets your people sign in once, and lets you decide who can open what: in the apps you build and
            in the tools you buy. Your apps run only where you allow, and stop when you say so.</p>
          <p class="actions">
            <a class="btn primary" [href]="links.console">Get started free</a>
            <a class="btn" routerLink="/products">See the products</a>
          </p>
        </div>
        <p class="hero-next" aria-hidden="true">Every app. Every person. <span>One sign-in.</span></p>
        <span class="hero-hint" aria-hidden="true">Scroll</span>
      </div>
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

    <section class="stack-section" aria-labelledby="stack">
      <div class="stack-copy">
        <p class="eyebrow">The platform</p>
        <h2 id="stack">Four layers, one console</h2>
        <p class="lead small">Each layer stands on the one below it, and every one is managed in the same console with the same SDKs.</p>
        <ol class="stack-legend">
          @for (layer of layers; track layer.name) { <li><a [routerLink]="'/products/' + layer.id"><strong>{{ layer.name }}</strong> {{ layer.text }}</a></li> }
        </ol>
      </div>
      <div class="stack-scene" aria-hidden="true">
        @for (layer of layers; track layer.name; let i = $index) {
          <div class="plate" [style.--i]="i"><span>{{ layer.name }}</span></div>
        }
      </div>
    </section>

    <section aria-labelledby="what">
      <h2 id="what">Everything in one place</h2>
      <p class="lead small">Sign-in is where it starts. The same console and SDKs also protect the apps you run, share links you can take
        back, send email and take payments.</p>
      <div class="grid">
        @for (product of products; track product.id) {
          <a class="card link-card" [routerLink]="'/products/' + product.id">
            <span class="card-icon"><gw-icon [name]="product.icon" [size]="22" /></span>
            <h3>{{ product.name }}</h3>
            <p>{{ product.tagline }}</p>
            <span class="more">How it works</span>
          </a>
        }
      </div>
      <p><a routerLink="/features">Every feature, with its guide</a></p>
    </section>

    <section aria-labelledby="latest">
      <h2 id="latest">From the blog</h2>
      <div class="post-list">
        @for (post of posts; track post.slug) {
          <a class="card link-card post-card" [routerLink]="'/blog/' + post.slug"><h3>{{ post.title }}</h3><p>{{ post.description }}</p></a>
        }
      </div>
      <p><a routerLink="/blog">Every post</a></p>
    </section>

    <section class="family-band" aria-labelledby="family">
      <h2 id="family">Made by {{ company.brand }}</h2>
      <p class="lead small">geeth.world is one of four {{ company.brand }} products, made in {{ company.city }}, Wisconsin.</p>
      <ul class="chips">
        @for (one of family; track one.id) { <li><a [href]="one.live">{{ one.name }}</a></li> }
      </ul>
      <p><a routerLink="/company">About the company</a></p>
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
  protected readonly posts = POSTS.slice(0, 3);
  protected readonly company = COMPANY;
  protected readonly family = FAMILY;
  protected readonly layers = [
    { id: 'single-sign-on', name: 'Sign-in', text: 'passkeys, MFA and one sign-on for every app' },
    { id: 'access-control', name: 'Access', text: 'roles, licences and resources found by themselves' },
    { id: 'app-protection', name: 'Runtime', text: 'start keys, the live view, kill and auto-shutdown' },
    { id: 'shared-links', name: 'Services', text: 'shared links, email and payments' },
  ];
  /** How far the page has scrolled through the hero, 0 to 1. */
  protected readonly progress = signal(0);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');

  constructor() {
    const [page, ends] = [inject(DOCUMENT), inject(DestroyRef)];
    afterNextRender(() => {
      const window = page.defaultView!;
      let waiting = 0;
      const measure = () => {
        waiting = 0;
        const box = this.stage().nativeElement.getBoundingClientRect();
        const room = box.height - window.innerHeight;
        this.progress.set(room > 0 ? Math.min(1, Math.max(0, -box.top / room)) : 0);
      };
      const look = () => (waiting ||= window.requestAnimationFrame(measure));
      measure();
      window.addEventListener('scroll', look, { passive: true });
      window.addEventListener('resize', look, { passive: true });
      ends.onDestroy(() => {
        window.removeEventListener('scroll', look);
        window.removeEventListener('resize', look);
      });
    });
    about('geeth.world: single sign-on and access management for every app', 'One sign-in for every app a company runs: roles, permissions and licences, apps that run only where you allow, security policy and audit. Free to start.', {
      ld: [
        { ...ORGANIZATION, logo: `${SITE.url}/icon-512.png` },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE.name, url: SITE.url, publisher: { '@type': 'Organization', name: COMPANY.brand, url: COMPANY.url } },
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
