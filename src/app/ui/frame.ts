import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The page around every screen of the sign-in site: the geeth.world mark, the content, and a
 * footer. `layout` picks a single card (sign-in, ID capture) or a wider page whose sections
 * bring their own cards (the account page).
 */
@Component({
  selector: 'app-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'frame', '[class.frame-page]': "layout() === 'page'" },
  template: `
    <header class="frame-head">
      <span class="brand">
        <svg class="brand-mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="frame-mark-sheen" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#6d93ff" />
              <stop offset="1" stop-color="#2f5bd3" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill="url(#frame-mark-sheen)" />
          <g fill="none" stroke="#fff" stroke-linecap="round">
            <circle cx="16" cy="16" r="8.5" stroke-width="2" />
            <path d="M7.5 16h17M16 7.5c-2.6 2.4-3.8 5.2-3.8 8.5s1.2 6.1 3.8 8.5M16 7.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5" stroke-width="1.5" />
          </g>
        </svg>
        <span class="brand-name">geeth.world</span>
      </span>
      <ng-content select="[frame-aside]" />
    </header>

    <main [class]="layout() === 'card' ? 'card' : 'page'"><ng-content /></main>

    <footer class="frame-foot">
      <span>© {{ year }} Geeth LLC</span>
      <span aria-hidden="true">·</span>
      <span class="secure">
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
          <path d="M7 10V7a5 5 0 0 1 10 0v3M5.5 10h13v10h-13z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
        </svg>
        Secure sign-in for every geeth.world app
      </span>
    </footer>
  `,
})
export class Frame {
  readonly layout = input<'card' | 'page'>('card');
  protected readonly year = new Date().getFullYear();
}
