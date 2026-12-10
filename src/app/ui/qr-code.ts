import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encodeQr, qrPath } from '../qr';

/**
 * A QR code for a setup or pairing link: black on white whatever the theme (scanners need the
 * contrast), with a 4-module quiet zone. Draws nothing if the text cannot be encoded.
 */
@Component({
  selector: 'app-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (code(); as c) {
      <svg class="qr" [attr.viewBox]="'0 0 ' + c.size + ' ' + c.size" role="img" [attr.aria-label]="label()">
        <rect [attr.width]="c.size" [attr.height]="c.size" fill="#fff" />
        <path [attr.d]="c.path" fill="#000" />
      </svg>
    }
  `,
})
export class QrCode {
  readonly text = input.required<string>();
  /** What the code is for, read out by screen readers. */
  readonly label = input.required<string>();

  protected readonly code = computed(() => {
    try {
      const qr = encodeQr(this.text());
      return { size: qr.size + 8, path: qrPath(qr) };
    } catch {
      return null;
    }
  });
}
