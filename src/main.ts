import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { AccountPage } from './app/account';
import { VerifyPage } from './app/verify';

// Three pages, no router package: /account is the account page, /verify the phone side of ID
// verification, everything else is sign-in.
const path = window.location.pathname;
const page = path.startsWith('/account') ? AccountPage : path.startsWith('/verify') ? VerifyPage : App;

bootstrapApplication(page, appConfig)
  .catch((err) => console.error(err));
