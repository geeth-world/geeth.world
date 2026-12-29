import { DOCUMENT } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';

import { addressOf, crumbs, describer, SUFFIX } from '../about.ts';
import { SITE } from '../site.ts';
import type { Doc } from '../doc.ts';
import { GROUPS } from '../docs/made/index.ts';
import { SearchButton } from '../parts/finder.ts';

type Area = 'guides' | 'trust';
const AREAS: Record<Area, { name: string; about: string }> = {
  guides: { name: 'Guides', about: 'How to use geeth.world, for developers and admins' },
  trust: { name: 'Trust center', about: 'Security, data handling and compliance of geeth.world, for buyers and auditors' },
};

/** A page of the docs: a guide, the trust center, or the front page of either. Both come from guru. */
@Component({
  selector: 'gw-doc',
  imports: [RouterLink, RouterLinkActive, SearchButton],
  template: `
    <div class="reading">
      <nav class="shelf" aria-label="Pages">
        <gw-search-button />
        <a class="shelf-home" [routerLink]="'/' + area()" routerLinkActive="here" [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page">{{ areaName() }}</a>
        @for (group of groups(); track group.title) {
          <h2>{{ group.title }}</h2>
          <ul>
            @for (one of group.pages; track one.path) {
              <li><a [routerLink]="'/' + one.path" routerLinkActive="here" ariaCurrentWhenActive="page">{{ one.title }}</a></li>
            }
          </ul>
        }
        <p class="shelf-other"><a [routerLink]="area() === 'guides' ? '/trust' : '/guides'">{{ area() === 'guides' ? 'Trust center' : 'Guides' }}</a></p>
      </nav>
      <article>
        <p class="path">
          <a [routerLink]="'/' + area()">{{ areaName() }}</a>
          @if (here(); as one) { <span class="sep" aria-hidden="true">/</span>{{ one.group }} }
        </p>
        <h1>{{ doc().title }}</h1>
        @if (doc().headings.length > 2) {
          <details class="inside">
            <summary>On this page</summary>
            <ul>
              @for (heading of doc().headings; track heading.id) {
                <li [class.under]="heading.level > 2"><a routerLink="." [fragment]="heading.id">{{ heading.text }}</a></li>
              }
            </ul>
          </details>
        }
        <div class="text" [innerHTML]="html()" (click)="clicked($event)"></div>
        <footer>
          <nav aria-label="Before and after this page">
            @if (before(); as one) { <a class="before" [routerLink]="'/' + one.path"><span>Before</span> {{ one.title }}</a> }
            @if (next(); as one) { <a class="next" [routerLink]="'/' + one.path"><span>Next</span> {{ one.title }}</a> }
          </nav>
          <p>Something missing or unclear? <a routerLink="/contact">Tell us</a>.</p>
        </footer>
      </article>
      <nav class="places" aria-label="On this page">
        @if (doc().headings.length > 2) {
          <h2>On this page</h2>
          <ul>
            @for (heading of doc().headings; track heading.id) {
              <li [class.under]="heading.level > 2">
                <a routerLink="." [fragment]="heading.id" [class.here]="heading.id === place()">{{ heading.text }}</a>
              </li>
            }
          </ul>
        }
      </nav>
    </div>
  `,
})
export class DocPage {
  readonly doc = input.required<Doc>();
  readonly path = input.required<string>();
  /** The heading above what is being read. */
  protected readonly place = signal('');
  private readonly router = inject(Router);
  private readonly page = inject(DOCUMENT);
  private readonly safe = inject(DomSanitizer);

  protected readonly area = computed<Area>(() => (this.path().startsWith('trust') ? 'trust' : 'guides'));
  protected readonly areaName = computed(() => AREAS[this.area()].name);
  protected readonly groups = computed(() => GROUPS[this.area()]);
  private readonly all = computed(() => this.groups().flatMap((group) => group.pages.map((one) => ({ ...one, group: group.title }))));
  private readonly at = computed(() => this.all().findIndex((one) => one.path === this.path()));
  protected readonly here = computed(() => this.all()[this.at()]);
  protected readonly before = computed(() => (this.at() > 0 ? this.all()[this.at() - 1] : undefined));
  protected readonly next = computed(() => (this.at() >= 0 ? this.all()[this.at() + 1] : this.all()[0]));
  // Our own pages, which tools/markdown.ts has made safe.
  protected readonly html = computed(() => this.safe.bypassSecurityTrustHtml(this.doc().html));

  constructor() {
    const [describe, ends] = [describer(), inject(DestroyRef)];
    effect(() => {
      const isFront = this.path() === this.area();
      const doc = this.doc();
      const title = isFront ? `${this.areaName()}${SUFFIX}` : `${doc.title}${SUFFIX}`;
      const description = (isFront ? '' : doc.summary) || `${isFront ? '' : `${doc.title}. `}${AREAS[this.area()].about}.`;
      const address = addressOf(`/${this.path()}`);
      const trail: [string, string][] = [[this.areaName(), `/${this.area()}`]];
      if (!isFront) trail.push([doc.title, `/${this.path()}`]);
      describe(title, description, {
        type: isFront ? 'website' : 'article',
        ld: [
          crumbs(...trail),
          ...(isFront ? [] : [{
            '@context': 'https://schema.org',
            '@type': 'TechArticle',
            headline: doc.title,
            description,
            url: address,
            inLanguage: 'en',
            isPartOf: { '@type': 'WebSite', name: SITE.name, url: SITE.url },
            publisher: { '@type': 'Organization', name: SITE.owner, url: SITE.url },
          }]),
        ],
      });
    });
    afterNextRender(() => {
      const window = this.page.defaultView!;
      let waits = 0;
      const look = () => {
        waits ||= window.requestAnimationFrame(() => {
          waits = 0;
          this.follow();
        });
      };
      window.addEventListener('scroll', look, { passive: true });
      ends.onDestroy(() => {
        window.removeEventListener('scroll', look);
        window.cancelAnimationFrame(waits);
      });
      this.follow();
    });
  }

  /** Marks the place in the list at the side, and keeps it in sight there. */
  private follow(): void {
    let place = '';
    for (const heading of this.page.querySelectorAll('.text :is(h2, h3)')) {
      if (heading.getBoundingClientRect().top > 140) break;
      place = heading.id;
    }
    if (place === this.place()) return;
    this.place.set(place);
    const list = this.page.querySelector('.places');
    const link = list?.querySelector<HTMLElement>(`a[href$="#${place}"]`);
    if (list && link) list.scrollTop = link.offsetTop - list.clientHeight / 2;
  }

  /** Links in the text go to other pages without loading the whole website again, and buttons copy the code beside them. */
  protected clicked(event: MouseEvent): void {
    const button = (event.target as Element).closest('button');
    if (button) return void this.copy(button);
    const link = (event.target as Element).closest('a');
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!link.href.startsWith(this.page.baseURI) || /\.\w+$/.test(new URL(link.href).pathname)) return;
    event.preventDefault();
    void this.router.navigateByUrl(`/${link.href.slice(this.page.baseURI.length)}`);
  }

  private async copy(button: HTMLButtonElement): Promise<void> {
    const text = button.parentElement!.querySelector('code')!.textContent ?? '';
    const isDone = await this.page.defaultView!.navigator.clipboard.writeText(text).then(() => true, () => false);
    button.textContent = isDone ? 'Copied' : 'Select it instead';
    setTimeout(() => (button.textContent = 'Copy'), 2000);
  }
}
