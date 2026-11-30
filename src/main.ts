import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { AccountPage } from './app/account';

// Two pages, no router package: /account is the account page, everything else is sign-in.
const page = window.location.pathname.startsWith('/account') ? AccountPage : App;

bootstrapApplication(page, appConfig)
  .catch((err) => console.error(err));
