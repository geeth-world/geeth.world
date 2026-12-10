import { ChangeDetectionStrategy, Component, effect, input, signal, untracked } from '@angular/core';
import { appInitials, myApps, type LaunchableApp } from './apps-api';
import { Icon } from './ui/icon';

/**
 * "My apps" on the account page: the apps of this tenant the person may sign in to, each opening
 * the app's own sign-in in a new tab. Apps show up once an administrator gives the person access
 * and sets the app's launch link.
 */
@Component({
  selector: 'app-my-apps',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  styles: `
    .app-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
    .app-tile {
      display: flex; align-items: center; gap: 12px; height: 100%; padding: 12px 14px;
      color: var(--text); text-decoration: none;
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
    }
    .app-tile:hover { border-color: var(--border-strong); background: var(--subtle); }
    .app-tile:hover .go { color: var(--accent); }
    .app-mark {
      display: inline-flex; align-items: center; justify-content: center; flex: none;
      width: 38px; height: 38px; border-radius: 10px;
      color: #fff; font-size: 14px; font-weight: 650; letter-spacing: 0.02em;
      background: linear-gradient(135deg, #6d93ff, #2f5bd3);
    }
    .app-text { flex: 1; min-width: 0; }
    .app-text strong, .app-text .meta { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .go { color: var(--muted); }
    .skeleton { height: 64px; border-radius: 12px; background: var(--subtle); animation: pulse 1.4s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.55; } }
    @media (prefers-reduced-motion: reduce) { .skeleton { animation: none; } }
    .apps-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 26px 20px; text-align: center;
      border: 1px dashed var(--border-strong); border-radius: 12px; }
    .apps-empty .tile { margin-bottom: 8px; color: var(--muted); background: var(--subtle); }
    .apps-empty p { margin: 0; max-width: 420px; color: var(--muted); font-size: 14px; }
    .apps-empty strong { font-size: 15px; }
    .quiet { margin: 0; color: var(--muted); font-size: 14px; }
  `,
  template: `
    <section class="panel" aria-labelledby="my-apps-title">
      <header class="panel-head">
        <span class="tile"><app-icon name="apps" /></span>
        <div><h2 id="my-apps-title">My apps</h2><p class="panel-sub">Apps you can sign in to with this account.</p></div>
      </header>
      @switch (state()) {
        @case ('loading') {
          <div class="app-grid" aria-hidden="true"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>
        }
        @case ('error') {
          <p class="quiet">Your apps couldn't be loaded right now. Reload the page to try again.</p>
        }
        @default {
          @if (apps().length) {
            <ul class="app-grid">
              @for (app of apps(); track app.id) {
                <li>
                  <a class="app-tile" [href]="app.launchUrl" target="_blank" rel="noopener" [attr.aria-label]="'Open ' + app.name + ' (opens in a new tab)'">
                    <span class="app-mark" aria-hidden="true">{{ initials(app.name) }}</span>
                    <span class="app-text"><strong>{{ app.name }}</strong><span class="meta">{{ app.host }}</span></span>
                    <span class="go"><app-icon name="external" [size]="18" /></span>
                  </a>
                </li>
              }
            </ul>
          } @else {
            <div class="apps-empty">
              <span class="tile"><app-icon name="apps" /></span>
              <strong>No apps to open yet</strong>
              <p>Apps appear here when an administrator gives you access to them and sets up a link to open them.</p>
            </div>
          }
        }
      }
    </section>
  `,
})
export class MyApps {
  /** The tenant's short name, from the account page's address. */
  readonly tenant = input.required<string>();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly apps = signal<LaunchableApp[]>([]);
  protected readonly initials = appInitials;

  constructor() {
    effect(() => {
      const tenant = this.tenant();
      untracked(() => void this.load(tenant));
    });
  }

  private async load(tenant: string): Promise<void> {
    this.state.set('loading');
    try {
      this.apps.set(await myApps(tenant));
      this.state.set('ready');
    } catch {
      // The rest of the page still works; the panel says so quietly.
      this.state.set('error');
    }
  }
}
