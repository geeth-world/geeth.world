import { Component } from '@angular/core';

/**
 * The mark of geeth.world: a globe that is also a G. The G's bar is the equator, in the accent colour; one meridian makes
 * the circle a world. It takes its colours from the theme, so it fits every one of them. public/favicon.svg and
 * public/logo.svg are the same drawing on a blue tile, for places outside the website.
 */
@Component({
  selector: 'gw-logo',
  host: { class: 'logo' },
  template: `
    <svg viewBox="0 0 32 32" [attr.width]="size" [attr.height]="size" aria-hidden="true" focusable="false">
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path class="ring" d="M23.35 9.3A10 10 0 1 0 26 16" stroke-width="3.2" />
        <path class="meridian" d="M16 6C12.2 9 12.2 23 16 26" stroke-width="2.2" />
        <path class="equator" d="M26 16H16.8" stroke-width="3.2" />
      </g>
    </svg>
  `,
  inputs: ['size'],
})
export class Logo {
  size = 30;
}
