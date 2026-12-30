import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { iconSvg } from '@geeth.io/theme';
import { findIcon } from '@geeth.io/theme/icons';

/**
 * An icon from Geeth Theme (docs/icons.md in the theme): any of its drawings and variants, in the colour of
 * the text around it and in the icon style the visitor picked. Decorative: hidden from screen readers.
 */
@Component({
  selector: 'gw-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gw-icon', 'aria-hidden': 'true', '[innerHTML]': 'svg()', '[style.--icon-size]': 'size() + "px"' },
  template: '',
})
export class Icon {
  readonly name = input.required<string>();
  readonly size = input(20);
  readonly #safe = inject(DomSanitizer);
  // The markup comes from the theme package, never from content, so it is trusted.
  protected readonly svg = computed(() => {
    const icon = findIcon(this.name());
    return this.#safe.bypassSecurityTrustHtml(icon ? iconSvg(icon) : '');
  });
}
