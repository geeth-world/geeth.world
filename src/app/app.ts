import { DOCUMENT, ViewportScroller } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA, inject, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { Finder } from './parts/finder.ts';
import { Logo } from './parts/logo.ts';
import { addressOf } from './about.ts';
import { PRODUCTS } from './products.ts';
import { LINKS, SITE } from './site.ts';

@Component({
  selector: 'gw-root',
  imports: [Finder, Logo, RouterLink, RouterLinkActive, RouterOutlet],
  schemas: [CUSTOM_ELEMENTS_SCHEMA], // <geeth-theme> comes from Geeth Theme
  template: `
    <button class="skip" type="button" (click)="skip()">Skip to the content</button>
    <header class="site-head">
      <a class="brand" routerLink="/" aria-label="geeth.world, home">
        <gw-logo />
        <span class="brand-name">geeth<span class="dot">.</span>world</span>
      </a>
      <button class="menu" type="button" [attr.aria-expanded]="isOpen()" aria-controls="main-nav" (click)="isOpen.set(!isOpen())">
        Menu
      </button>
      <nav id="main-nav" aria-label="Main" [class.open]="isOpen()">
        <a routerLink="/products" routerLinkActive="here" ariaCurrentWhenActive="page">Products</a>
        <a routerLink="/features" routerLinkActive="here" ariaCurrentWhenActive="page">Features</a>
        <a routerLink="/guides" routerLinkActive="here" ariaCurrentWhenActive="page">Docs</a>
        <a routerLink="/blog" routerLinkActive="here" ariaCurrentWhenActive="page">Blog</a>
        <a routerLink="/pricing" routerLinkActive="here" ariaCurrentWhenActive="page">Pricing</a>
        <a routerLink="/security" routerLinkActive="here" ariaCurrentWhenActive="page">Security</a>
        <a routerLink="/contact" routerLinkActive="here" ariaCurrentWhenActive="page">Contact</a>
      </nav>
      <!-- Geeth Theme: light and dark, and the panel with every theme, palette and font. -->
      <geeth-theme class="site-theme" label="Theme" theme="geeth"></geeth-theme>
      <a class="btn small primary start" [href]="links.console">Get started free</a>
    </header>
    <main id="main" tabindex="-1"><router-outlet /></main>
    <footer class="site-foot">
      <div>
        <a class="brand small" routerLink="/"><gw-logo [size]="22" /> geeth.world</a>
        <p>Single sign-on and access management for every app.<br />© 2026 {{ site.owner }}. All rights reserved.</p>
      </div>
      <nav aria-label="Products">
        @for (product of products; track product.id) { <a [routerLink]="'/products/' + product.id">{{ product.name }}</a> }
      </nav>
      <nav aria-label="More">
        <a routerLink="/guides/getting-started">Getting started</a>
        <a routerLink="/guides/developers">Developers</a>
        <a routerLink="/guides">Guides</a>
        <a routerLink="/trust">Trust center</a>
        <a routerLink="/company">Company</a>
        <a href="blog/feed.xml">RSS</a>
        <a routerLink="/trust/responsible-disclosure">Report a vulnerability</a>
        <a routerLink="/trust/status">Status</a>
        <a [href]="links.console">Console</a>
      </nav>
    </footer>
    <gw-finder />
  `,
})
export class App {
  protected readonly links = LINKS;
  protected readonly site = SITE;
  protected readonly products = PRODUCTS;
  protected readonly isOpen = signal(false);
  private readonly page = inject(DOCUMENT);

  constructor() {
    // Headings that a link leads to stay below the bar at the top.
    inject(ViewportScroller).setOffset(() => [0, (this.page.querySelector<HTMLElement>('.site-head')?.offsetHeight ?? 72) + 16]);
    const meta = inject(Meta);
    inject(Router).events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      this.isOpen.set(false);
      // One address per page for search engines, whatever address it was reached by.
      const address = addressOf(event.urlAfterRedirects);
      let link = this.page.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = this.page.createElement('link');
        link.rel = 'canonical';
        this.page.head.appendChild(link);
      }
      link.href = address;
      meta.updateTag({ property: 'og:url', content: address }, 'property="og:url"');
    });
  }

  protected skip(): void {
    this.page.getElementById('main')?.focus();
  }
}
