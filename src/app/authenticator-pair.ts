import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Frame } from './ui/frame';
import { Icon } from './ui/icon';

/**
 * geeth.world/authenticator/pair#api=…&token=…: the claimed https link the account page's QR code
 * holds. With the Authenticator app installed, the phone's App Link / universal link opens the app
 * straight to the pairing; without it, this page says what to do. The token lives in the URL
 * fragment, so it is never sent to any server (this one included), and the page never shows it.
 */
@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Frame, Icon],
  template: `
    <app-frame>
      <span class="state-icon"><app-icon name="devices" [size]="24" /></span>
      <h1>Open this in the Authenticator app</h1>
      <p class="muted">This link pairs your phone with your geeth.world account. Install the geeth.world Authenticator app, then scan the QR code again from inside the app (Add, then Scan).</p>
      <p class="hint">If you did not ask to pair a phone, ignore this link and close the page.</p>
    </app-frame>
  `,
})
export class AuthenticatorPairPage {}
