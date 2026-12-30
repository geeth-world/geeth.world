import { Component, computed, effect, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { addressOf, crumbs, describer, SUFFIX } from '../about.ts';
import { PRODUCTS, productOf } from '../products.ts';
import { Icon } from '../parts/icon.ts';
import { LINKS, SITE } from '../site.ts';

/** /products: every product, one card each. */
@Component({
  selector: 'gw-products',
  imports: [Icon, RouterLink],
  template: `
    <section class="page-head">
      <h1>Products</h1>
      <p class="lead">Everything geeth.world does, in one place: sign-in and single sign-on, roles and licences, protection for the apps
        you run, shared links, email, payments, provisioning, and security reports. One console, one set of SDKs.</p>
    </section>
    <div class="grid products">
      @for (product of products; track product.id) {
        <a class="card link-card" [routerLink]="product.id">
          <span class="card-icon"><gw-icon [name]="product.icon" [size]="22" /></span>
          <h2>{{ product.name }}</h2>
          <p>{{ product.tagline }}</p>
          <span class="more">How it works</span>
        </a>
      }
    </div>
    <p class="actions">
      <a class="btn primary" [href]="links.console">Get started free</a>
      <a class="btn" routerLink="/features">Every feature</a>
    </p>
  `,
})
export class Products {
  protected readonly products = PRODUCTS;
  protected readonly links = LINKS;

  constructor() {
    describer()(`Products${SUFFIX}`, 'Single sign-on, RBAC with roles and licences, app protection with start keys, secure shared links, email, payments, SCIM provisioning and security scans.', {
      ld: [
        crumbs(['Products', '/products']),
        {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          itemListElement: PRODUCTS.map((product, i) => ({ '@type': 'ListItem', position: i + 1, name: product.title, url: addressOf(`/products/${product.id}`) })),
        },
      ],
    });
  }
}

/** /products/<id>: what one product is, how it works, what you control, what to know, and its guides. */
@Component({
  selector: 'gw-product',
  imports: [RouterLink],
  template: `
    @let it = product();
    <section class="page-head">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/products">Products</a><span class="sep" aria-hidden="true">/</span><span>{{ it.name }}</span></nav>
      <h1>{{ it.title }}</h1>
      <p class="lead">{{ it.tagline }}</p>
      <p class="actions">
        <a class="btn primary" [href]="links.console">Get started free</a>
        <a class="btn" [routerLink]="'/' + it.guides[0]!.path">Read the guide</a>
      </p>
    </section>

    <section class="product-intro"><p>{{ it.intro }}</p></section>

    <section aria-labelledby="how">
      <h2 id="how">How it works</h2>
      <ol class="steps">
        @for (step of it.steps; track step.title) {
          <li><h3>{{ step.title }}</h3><p>{{ step.text }}</p></li>
        }
      </ol>
    </section>

    <section aria-labelledby="what">
      <h2 id="what">What you get</h2>
      <div class="grid">
        @for (point of it.points; track point.title) {
          <article class="card"><h3>{{ point.title }}</h3><p>{{ point.text }}</p></article>
        }
      </div>
    </section>

    <section class="callout" aria-labelledby="know">
      <h2 id="know">Good to know</h2>
      <ul>
        @for (note of it.notes; track note) { <li>{{ note }}</li> }
      </ul>
    </section>

    <section aria-labelledby="guides">
      <h2 id="guides">Guides</h2>
      <ul class="guide-list">
        @for (guide of it.guides; track guide.path) { <li><a [routerLink]="'/' + guide.path">{{ guide.title }}</a></li> }
      </ul>
    </section>

    <nav class="product-more" aria-label="Other products">
      <h2>More from geeth.world</h2>
      <ul class="chips">
        @for (other of others(); track other.id) { <li><a [routerLink]="'/products/' + other.id">{{ other.name }}</a></li> }
      </ul>
    </nav>
  `,
})
export class ProductPage {
  /** From the address (/products/:id); the route only matches known products. */
  readonly id = input.required<string>();
  protected readonly product = computed(() => productOf(this.id())!);
  protected readonly others = computed(() => PRODUCTS.filter((product) => product.id !== this.id()));
  protected readonly links = LINKS;

  constructor() {
    const describe = describer();
    effect(() => {
      const it = this.product();
      const address = addressOf(`/products/${it.id}`);
      describe(`${it.title}${SUFFIX}`, it.description, {
        ld: [
          crumbs(['Products', '/products'], [it.name, `/products/${it.id}`]),
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: it.title,
            description: it.description,
            url: address,
            keywords: it.keywords.join(', '),
            isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.url },
            about: { '@type': 'SoftwareApplication', name: SITE.name, applicationCategory: 'SecurityApplication', operatingSystem: 'Web' },
            mainEntity: {
              '@type': 'HowTo',
              name: `How ${it.name} works`,
              step: it.steps.map((step, i) => ({ '@type': 'HowToStep', position: i + 1, name: step.title, text: step.text })),
            },
          },
        ],
      });
    });
  }
}
