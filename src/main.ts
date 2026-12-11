import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { AccountPage } from './app/account';
import { AuthenticatorPairPage } from './app/authenticator-pair';
import { DevicePage } from './app/device';
import { InvitePage } from './app/invite';
import { VerifyPage } from './app/verify';

// Six pages, no router package: /account is the account page, /verify the phone side of ID
// verification, /device approves a TV or CLI sign-in, /invite activates an invited account,
// everything else is sign-in.
const path = window.location.pathname;
const page = path.startsWith('/account') ? AccountPage
  : path.startsWith('/authenticator/pair') ? AuthenticatorPairPage
  : path.startsWith('/verify') ? VerifyPage
  : path.startsWith('/device') ? DevicePage
  : path.startsWith('/invite') ? InvitePage
  : App;

bootstrapApplication(page, appConfig)
  .catch((err) => console.error(err));
