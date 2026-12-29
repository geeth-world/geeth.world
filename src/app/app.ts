import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, InjectionToken, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ContactPage, FeaturesPage, HomePage, NotFoundPage, PricingPage, SecurityPage } from './pages';
import { ROUTES, resolveRoute } from './routes';
import { LINKS, SITE } from './site';

/** The path being shown. The site has no router package: each page is its own address, served index.html. */
export const PATH = new InjectionToken<string>('PATH', { providedIn: 'root', factory: () => window.location.pathname });

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HomePage, FeaturesPage, PricingPage, SecurityPage, ContactPage, NotFoundPage],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <a class="skip" href="#main">Skip to the content</a>
    <header class="site-head">
      <a class="brand" href="/" aria-label="geeth.world, home">
        <svg class="brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="mark-sheen" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#6d93ff" />
              <stop offset="1" stop-color="#2f5bd3" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill="url(#mark-sheen)" />
          <g fill="none" stroke="#fff" stroke-linecap="round">
            <circle cx="16" cy="16" r="8.5" stroke-width="2" />
            <path d="M7.5 16h17M16 7.5c-2.6 2.4-3.8 5.2-3.8 8.5s1.2 6.1 3.8 8.5M16 7.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5" stroke-width="1.5" />
          </g>
        </svg>
        <span class="brand-name">geeth.world</span>
      </a>
      <nav aria-label="Main">
        <ul>
          @for (r of nav; track r.id) {
            <li><a [href]="r.path" [attr.aria-current]="r.id === route.id ? 'page' : null">{{ r.label }}</a></li>
          }
        </ul>
      </nav>
      <!-- Geeth Theme (libs/ts/internal/theme): light/dark and the panel with every theme, palette and font. -->
      <geeth-theme class="site-theme" label="Theme"></geeth-theme>
      <a class="btn small primary" [href]="links.console">Get started free</a>
    </header>

    <main id="main" tabindex="-1">
      @switch (route.id) {
        @case ('home') { <app-home /> }
        @case ('features') { <app-features /> }
        @case ('pricing') { <app-pricing /> }
        @case ('security') { <app-security /> }
        @case ('contact') { <app-contact /> }
        @default { <app-not-found /> }
      }
    </main>

    <footer class="site-foot">
      <nav aria-label="Footer">
        <ul>
          <li><a [href]="links.docs">Docs</a></li>
          <li><a [href]="links.trust">Trust center</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </nav>
      <p>© {{ year }} {{ owner }}</p>
    </footer>
  `,
})
export class App {
  protected readonly route = resolveRoute(inject(PATH));
  protected readonly nav = ROUTES;
  protected readonly links = LINKS;
  protected readonly owner = SITE.owner;
  protected readonly year = new Date().getFullYear();

  constructor() {
    inject(Title).setTitle(this.route.title);
    const meta = inject(Meta);
    meta.updateTag({ name: 'description', content: this.route.description });
    // The 404 page must not be indexed.
    if (this.route.id === 'not-found') meta.updateTag({ name: 'robots', content: 'noindex' });
    else meta.removeTag('name="robots"');
  }
}
