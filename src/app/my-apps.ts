import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { appInitials, favouriteError, myApps, noteOpened, setFavourite, type AppFilter, type LaunchableApp } from './apps-api';
import { Icon, type IconName } from './ui/icon';

/** How long the search waits after the last key before asking the server. */
export const SEARCH_DELAY_MS = 300;

const FILTERS: { id: AppFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'recent', label: 'Recently used' },
];

/**
 * "My apps" on the account page: the apps of this project the person may open, each opening the
 * app's own sign-in in a new tab. Searched and paged by the server (a project can have thousands
 * of apps), with favourites and recently used apps.
 */
@Component({
  selector: 'app-my-apps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styles: `
    .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px; }
    .filters { display: inline-flex; gap: 2px; padding: 3px; border: 1px solid var(--border); border-radius: 10px; background: var(--subtle); }
    .filters button {
      height: 32px; padding: 0 12px; font-size: 13.5px; font-weight: 550;
      color: var(--muted); background: transparent; border: 0; border-radius: 8px;
    }
    .filters button:hover:not(:disabled) { color: var(--text); background: transparent; }
    .filters button[aria-pressed='true'] { color: var(--text); background: var(--card); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); }
    .search { position: relative; flex: 1 1 220px; max-width: 320px; }
    .search .icon { position: absolute; left: 12px; top: 11px; color: var(--muted); pointer-events: none; }
    .search input { height: 40px; margin: 0; padding-left: 38px; }
    .app-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
    .app-item { position: relative; }
    .app-tile {
      display: flex; align-items: center; gap: 12px; height: 100%; padding: 12px 44px 12px 14px;
      color: var(--text); text-decoration: none;
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
    }
    .app-tile:hover { border-color: var(--border-strong); background: var(--subtle); }
    .app-mark {
      display: inline-flex; align-items: center; justify-content: center; flex: none;
      width: 38px; height: 38px; border-radius: 10px;
      color: #fff; font-size: 14px; font-weight: 650; letter-spacing: 0.02em;
      background: linear-gradient(135deg, #6d93ff, #2f5bd3);
    }
    .app-mark.saml { background: linear-gradient(135deg, #43b39a, #1f7f6b); }
    .app-mark.bookmark { background: linear-gradient(135deg, #a3a9b8, #6b7284); }
    .app-text { flex: 1; min-width: 0; }
    .app-text strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .meta { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--muted); font-size: 13px; }
    .host { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .kind { flex: none; padding: 0 6px; border: 1px solid var(--border); border-radius: 6px;
      color: var(--muted); font-size: 11px; font-weight: 600; letter-spacing: 0.03em; line-height: 17px; vertical-align: 1px; }
    .fav {
      position: absolute; top: 50%; right: 8px; transform: translateY(-50%);
      width: 32px; height: 32px; padding: 0; color: var(--muted); background: transparent; border: 0; border-radius: 8px;
    }
    .fav:hover:not(:disabled) { color: var(--text); background: var(--subtle); }
    .fav[aria-pressed='true'] { color: #e0a100; }
    .fav[aria-pressed='true'] ::ng-deep path { fill: currentColor; }
    .more { display: flex; justify-content: center; margin-top: 14px; }
    .skeleton { height: 64px; border-radius: 12px; background: var(--subtle); animation: pulse 1.4s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.55; } }
    @media (prefers-reduced-motion: reduce) { .skeleton { animation: none; } }
    .apps-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 26px 20px; text-align: center;
      border: 1px dashed var(--border-strong); border-radius: 12px; }
    .apps-empty .tile { margin-bottom: 8px; color: var(--muted); background: var(--subtle); }
    .apps-empty p { margin: 0; max-width: 420px; color: var(--muted); font-size: 14px; }
    .apps-empty strong { font-size: 15px; }
    .quiet { margin: 0; color: var(--muted); font-size: 14px; }
    .fav-error { margin: 0 0 12px; }
  `,
  template: `
    <section class="panel" aria-labelledby="my-apps-title">
      <header class="panel-head">
        <span class="tile"><app-icon name="apps" /></span>
        <div><h2 id="my-apps-title">My apps</h2><p class="panel-sub">Apps you can sign in to with this account.</p></div>
      </header>
      <div class="toolbar">
        <div class="filters" role="group" aria-label="Show">
          @for (f of filters; track f.id) {
            <button type="button" [attr.aria-pressed]="filter() === f.id" (click)="choose(f.id)">{{ f.label }}</button>
          }
        </div>
        <div class="search">
          <app-icon name="search" [size]="18" />
          <input type="search" aria-label="Search apps" placeholder="Search apps" autocomplete="off" maxlength="100"
            [value]="query()" (input)="search($any($event.target).value)" />
        </div>
      </div>
      @if (favError(); as message) {
        <p class="notice warn fav-error" role="alert"><app-icon name="alert" [size]="18" /><span>{{ message }}</span></p>
      }
      @switch (state()) {
        @case ('loading') {
          <div class="app-grid" aria-hidden="true"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>
        }
        @case ('error') {
          <p class="quiet">Your apps couldn't be loaded right now. Reload the page to try again.</p>
        }
        @default {
          @if (apps().length) {
            <ul class="app-grid" aria-live="polite">
              @for (app of apps(); track app.id) {
                <li class="app-item">
                  <a class="app-tile" [href]="app.launchUrl" target="_blank" rel="noopener" (click)="opened(app)"
                    [attr.aria-label]="'Open ' + app.name + ' (opens in a new tab)'">
                    <span class="app-mark" [class.saml]="app.kind === 'saml'" [class.bookmark]="app.kind === 'bookmark'" aria-hidden="true">{{ initials(app.name) }}</span>
                    <span class="app-text">
                      <strong>{{ app.name }}</strong>
                      <span class="meta"><span class="host">{{ app.host }}</span>@if (app.kind === 'saml') {<span class="kind">SAML</span>} @else if (app.kind === 'bookmark') {<span class="kind">Bookmark</span>}</span>
                    </span>
                  </a>
                  <button type="button" class="fav" [attr.aria-pressed]="app.favourite" [disabled]="pending().has(app.id)"
                    [attr.aria-label]="(app.favourite ? 'Remove ' + app.name + ' from favourites' : 'Add ' + app.name + ' to favourites')"
                    [attr.title]="app.favourite ? 'Remove from favourites' : 'Add to favourites'" (click)="toggle(app)">
                    <app-icon name="star" [size]="18" />
                  </button>
                </li>
              }
            </ul>
            @if (next()) {
              <div class="more">
                <button type="button" class="secondary small" (click)="more()" [disabled]="loadingMore()">{{ loadingMore() ? 'Loading…' : 'Show more' }}</button>
              </div>
            }
            @if (moreFailed()) {
              <p class="quiet more">More apps couldn't be loaded. Try again.</p>
            }
          } @else {
            <div class="apps-empty">
              <span class="tile"><app-icon [name]="emptyIcon()" /></span>
              <strong>{{ empty().title }}</strong>
              <p>{{ empty().text }}</p>
            </div>
          }
        }
      }
    </section>
  `,
})
export class MyApps {
  /** The project's short name, from the account page's address. */
  readonly tenant = input.required<string>();
  protected readonly filters = FILTERS;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly apps = signal<LaunchableApp[]>([]);
  protected readonly next = signal<string | null>(null);
  protected readonly filter = signal<AppFilter>('all');
  protected readonly query = signal('');
  protected readonly loadingMore = signal(false);
  protected readonly moreFailed = signal(false);
  /** Apps whose favourite is being saved. */
  protected readonly pending = signal<ReadonlySet<string>>(new Set());
  protected readonly favError = signal<string | null>(null);
  protected readonly initials = appInitials;
  /** Answers to older requests (a search typed over) are dropped. */
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const tenant = this.tenant();
      untracked(() => {
        this.query.set('');
        this.filter.set('all');
        void this.load(tenant);
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected emptyIcon(): IconName {
    return this.query().trim() ? 'search' : this.filter() === 'favourites' ? 'star' : this.filter() === 'recent' ? 'clock' : 'apps';
  }

  protected empty(): { title: string; text: string } {
    const q = this.query().trim();
    if (q) return { title: `No apps match "${q}"`, text: 'Check the spelling, or search for another name.' };
    if (this.filter() === 'favourites') {
      return { title: 'No favourites yet', text: 'Select the star on an app to keep it here, ready to open.' };
    }
    if (this.filter() === 'recent') {
      return { title: 'Nothing opened lately', text: 'Apps you open from this page show up here, newest first.' };
    }
    return { title: 'No apps to open yet', text: 'Apps appear here when an administrator gives you access to them and sets up a link to open them.' };
  }

  protected choose(filter: AppFilter): void {
    if (filter === this.filter()) return;
    this.filter.set(filter);
    clearTimeout(this.timer);
    void this.load(this.tenant());
  }

  protected search(value: string): void {
    this.query.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(this.tenant()), SEARCH_DELAY_MS);
  }

  protected async more(): Promise<void> {
    const after = this.next();
    if (!after || this.loadingMore()) return;
    const seq = this.seq;
    this.loadingMore.set(true);
    this.moreFailed.set(false);
    try {
      const page = await myApps(this.tenant(), { q: this.query(), filter: this.filter(), after });
      if (seq !== this.seq) return;
      const seen = new Set(this.apps().map((a) => a.id));
      this.apps.update((list) => [...list, ...page.apps.filter((a) => !seen.has(a.id))]);
      this.next.set(page.next);
    } catch {
      if (seq === this.seq) this.moreFailed.set(true);
    } finally {
      if (seq === this.seq) this.loadingMore.set(false);
    }
  }

  /** Remembers the app for "Recently used"; the link itself opens the app in a new tab. */
  protected opened(app: LaunchableApp): void {
    void noteOpened(this.tenant(), app.id);
  }

  /** Stars or unstars at once, and puts it back if the server refuses. */
  protected async toggle(app: LaunchableApp): Promise<void> {
    const want = !app.favourite;
    const tenant = this.tenant();
    const before = this.apps();
    this.favError.set(null);
    this.pending.update((s) => new Set(s).add(app.id));
    this.apps.update((list) => list.map((a) => (a.id === app.id ? { ...a, favourite: want } : a)));
    try {
      const stored = await setFavourite(tenant, app.id, want);
      this.apps.update((list) => list.map((a) => (a.id === app.id ? { ...a, favourite: stored } : a)));
      // In "Favourites", an app no longer starred leaves the list.
      if (!stored && this.filter() === 'favourites') this.apps.update((list) => list.filter((a) => a.id !== app.id));
    } catch (err) {
      this.apps.set(before);
      this.favError.set(favouriteError(err));
    } finally {
      this.pending.update((s) => {
        const copy = new Set(s);
        copy.delete(app.id);
        return copy;
      });
    }
  }

  private async load(tenant: string): Promise<void> {
    const seq = ++this.seq;
    this.state.set('loading');
    this.moreFailed.set(false);
    this.loadingMore.set(false);
    try {
      const page = await myApps(tenant, { q: this.query(), filter: this.filter() });
      if (seq !== this.seq) return;
      this.apps.set(page.apps);
      this.next.set(page.next);
      this.state.set('ready');
    } catch {
      // The rest of the page still works; the panel says so quietly.
      if (seq === this.seq) this.state.set('error');
    }
  }
}
