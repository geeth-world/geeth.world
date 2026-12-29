import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';

import { addressOf, crumbs, describer, SUFFIX } from '../about.ts';
import { POSTS } from '../blog/made/index.ts';
import type { Doc } from '../doc.ts';
import { COMPANY } from '../family.ts';
import { SITE } from '../site.ts';

const dateOf = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** /blog: every post, newest first. */
@Component({
  selector: 'gw-blog',
  imports: [RouterLink],
  template: `
    <section class="page-head">
      <p class="eyebrow">Blog</p>
      <h1>How geeth.world is built</h1>
      <p class="lead">Notes from the team on single sign-on, access control and keeping apps safe: what we built, and why.</p>
      <p><a class="more" href="blog/feed.xml">RSS feed</a></p>
    </section>
    <div class="post-list">
      @for (post of posts; track post.slug) {
        <a class="card link-card post-card reveal" [routerLink]="post.slug">
          <p class="post-meta"><time [attr.datetime]="post.date">{{ dateOf(post.date) }}</time> · {{ post.minutes }} min read</p>
          <h2>{{ post.title }}</h2>
          <p>{{ post.description }}</p>
          <p class="tags">@for (tag of post.tags; track tag) { <span>{{ tag }}</span> }</p>
        </a>
      }
    </div>
  `,
})
export class Blog {
  protected readonly posts = POSTS;
  protected readonly dateOf = dateOf;

  constructor() {
    describer()(`Blog${SUFFIX}`, 'Notes from the geeth.world team on single sign-on, access control, shared links, app protection and design.', {
      ld: [
        crumbs(['Blog', '/blog']),
        {
          '@context': 'https://schema.org',
          '@type': 'Blog',
          name: `${SITE.name} blog`,
          url: addressOf('/blog'),
          publisher: { '@type': 'Organization', name: COMPANY.brand, legalName: COMPANY.legalName, url: COMPANY.url },
          blogPost: POSTS.map((post) => ({ '@type': 'BlogPosting', headline: post.title, url: addressOf(`/blog/${post.slug}`), datePublished: post.date })),
        },
      ],
    });
  }
}

/** /blog/<slug>: one post. */
@Component({
  selector: 'gw-post',
  imports: [RouterLink],
  template: `
    @let it = post();
    <article class="post">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/blog">Blog</a><span class="sep" aria-hidden="true">/</span><span>{{ it.title }}</span></nav>
      <h1>{{ it.title }}</h1>
      <p class="post-meta"><time [attr.datetime]="it.date">{{ dateOf(it.date) }}</time> · {{ it.minutes }} min read · {{ company.brand }}</p>
      <div class="text" [innerHTML]="html()" (click)="clicked($event)"></div>
      <p class="tags">@for (tag of it.tags; track tag) { <span>{{ tag }}</span> }</p>
    </article>
    <nav class="post-more" aria-label="More posts">
      <h2>More from the blog</h2>
      <div class="post-list">
        @for (other of others(); track other.slug) {
          <a class="card link-card post-card" [routerLink]="'/blog/' + other.slug"><h3>{{ other.title }}</h3><p>{{ other.description }}</p></a>
        }
      </div>
    </nav>
  `,
})
export class PostPage {
  /** From the resolver: the post's text. */
  readonly body = input.required<Doc>();
  readonly slug = input.required<string>();
  protected readonly post = computed(() => POSTS.find((post) => post.slug === this.slug())!);
  protected readonly others = computed(() => POSTS.filter((post) => post.slug !== this.slug()).slice(0, 3));
  protected readonly company = COMPANY;
  protected readonly dateOf = dateOf;
  private readonly safe = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly page = inject(DOCUMENT);
  // Our own posts, which tools/markdown.ts has made safe.
  protected readonly html = computed(() => this.safe.bypassSecurityTrustHtml(this.body().html));

  constructor() {
    const describe = describer();
    effect(() => {
      const it = this.post();
      const address = addressOf(`/blog/${it.slug}`);
      describe(`${it.title}${SUFFIX}`, it.description, {
        type: 'article',
        ld: [
          crumbs(['Blog', '/blog'], [it.title, `/blog/${it.slug}`]),
          {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: it.title,
            description: it.description,
            url: address,
            mainEntityOfPage: address,
            datePublished: it.date,
            dateModified: it.date,
            keywords: it.tags.join(', '),
            wordCount: it.minutes * 220,
            image: `${SITE.url}/og.png`,
            inLanguage: 'en',
            author: { '@type': 'Organization', name: COMPANY.brand, url: COMPANY.url },
            publisher: { '@type': 'Organization', name: COMPANY.brand, legalName: COMPANY.legalName, url: COMPANY.url, logo: { '@type': 'ImageObject', url: `${SITE.url}/icon-512.png` } },
          },
        ],
      });
    });
  }

  /** Links between pages of this website open without loading the page again. */
  protected clicked(event: MouseEvent): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = (event.target as Element).closest('a');
    if (!link || !link.href.startsWith(this.page.baseURI) || /\.\w+$/.test(new URL(link.href).pathname)) return;
    event.preventDefault();
    void this.router.navigateByUrl(`/${link.href.slice(this.page.baseURI.length)}`);
  }
}
