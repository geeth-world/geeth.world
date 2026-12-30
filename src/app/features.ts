/**
 * Every feature of geeth.world, in groups, each with the guide that explains it. Write only what the product does today and
 * the guides describe: no plans, numbers or promises that are not in them.
 */
export interface Feature {
  title: string;
  text: string;
  /** The page of the docs, such as guides/permissions. */
  guide: string;
}

export interface FeatureGroup {
  id: string;
  title: string;
  lead: string;
  features: Feature[];
}

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: 'sign-in',
    title: 'Sign-in',
    lead: 'A sign-in page that is yours, with the methods and rules you choose.',
    features: [
      { title: 'Passkeys and two-step verification', text: 'Passwords, passkeys, security keys, authenticator-app codes and phone approval. Choose per project which methods are allowed and when two-step verification is required.', guide: 'guides/security-policy' },
      { title: 'Your brand on the sign-in page', text: 'Your logo, colours, font and wording on the hosted page, with a preview of the sign-in, error and not-allowed pages before you save.', guide: 'guides/branding' },
      { title: 'Your own sign-in address', text: 'Show the sign-in page at an address of yours, such as login.yourapp.com, after a DNS check.', guide: 'guides/custom-domain' },
      { title: 'Google, Microsoft and other providers', text: 'Let people continue with the account they already have, while you keep control of access in one place.', guide: 'guides/federation' },
      { title: 'Pop-up and embedded login', text: 'Sign in from a pop-up window, or, if you accept the extra risk, from a form inside your own app.', guide: 'guides/popup-and-embedded-login' },
      { title: 'Help and self-service for your people', text: 'An account page with every app a person can open, where they are signed in (with sign-out for other devices), and their password, passkeys and two-step verification. An authenticator app approves sign-ins by phone, and a help page you can share explains it all.', guide: 'guides/account-help' },
    ],
  },
  {
    id: 'single-sign-on',
    title: 'One sign-in for every app',
    lead: 'People sign in once and are signed in to every app of the project.',
    features: [
      { title: 'More than a thousand apps per project', text: 'Your own apps and SaaS tools from the catalogue, such as AWS, Microsoft 365 and Google Workspace, through OpenID Connect and SAML. Signing out ends the session everywhere.', guide: 'guides/single-sign-on' },
      { title: 'Web, mobile, desktop, TV and command line', text: 'Native apps sign in through the browser. TVs and command-line tools show a short code to enter on a phone or laptop.', guide: 'guides/native-apps' },
      { title: 'Live connections', text: 'WebSocket and Socket.IO servers check who is connecting with one-time tickets, and can check a permission on every message.', guide: 'guides/websockets' },
      { title: 'Standards, not lock-in', text: 'OpenID Connect, OAuth 2.1 and SAML 2.0. Any standard library works, and every token and endpoint is documented.', guide: 'guides/protocol-reference' },
    ],
  },
  {
    id: 'access',
    title: 'Who can open what',
    lead: 'Decide what each person may do in each app, from one console.',
    features: [
      { title: 'Roles, permissions and groups', text: 'Per-app roles built from permissions such as orders.read, and groups of people that carry roles. A login permission decides who may sign in at all.', guide: 'guides/permissions' },
      { title: 'Licences', text: 'Licences that switch on apps and grant permissions, with end dates. Every new app starts with Full Access and an Admin role.', guide: 'guides/licences' },
      { title: 'Resources found by themselves', text: 'While your app runs, the SDKs report the URLs it serves and the permissions its code checks. You add what you want, one at a time, from the Available tab.', guide: 'guides/resources' },
      { title: 'Guests', text: 'Let signed-out visitors do a little, such as fill a cart, under a Guest role you keep small, and keep their work when they sign in.', guide: 'guides/guest-sessions' },
      { title: 'Where and when', text: 'Limit an app to countries, regions and hours, and keep out VPNs and proxies. Checked at sign-in, while people stay signed in, and on every request.', guide: 'guides/guest-sessions' },
      { title: 'Changes that take effect at once', text: 'Turn someone off, sign them out or change their roles, and every running copy of your app hears it within seconds.', guide: 'guides/live-runtime' },
    ],
  },
  {
    id: 'runtime',
    title: 'Run your apps safely',
    lead: 'Your app only runs where you let it, and stops when you say so.',
    features: [
      { title: 'Start keys', text: 'An app server starts only with a key from the console: one-time, or reusable for many copies, with an end date. Credentials change on their own, hourly to monthly.', guide: 'guides/starting-apps' },
      { title: 'Live view of every running copy', text: 'Each copy of your frontend, backend and socket server, where it runs, its SDK version, its logs, visits and permission checks, as they happen.', guide: 'guides/live-runtime' },
      { title: 'Kill and auto-shutdown', text: 'Stop a copy at once from the console, or let it shut itself down when its credential ends, so a copy taken from your servers stops working.', guide: 'guides/live-runtime' },
      { title: 'Security updates that happen', text: 'When an SDK gets a security fix you are told in the console and by email, with a deadline by severity. Apps that do not update are stopped.', guide: 'guides/sdk-updates' },
    ],
  },
  {
    id: 'developers',
    title: 'Made for developers',
    lead: 'npm install, a few settings, and your app has sign-in and permissions.',
    features: [
      { title: 'Sign-in SDK', text: 'A Node package that signs people in on your backend and keeps tokens out of the browser, and a browser package for Angular and any other framework.', guide: 'guides/sso-sdk' },
      { title: 'Roles and permissions SDK', text: 'can() on routes and in templates, in the backend and the browser, from the same permissions you manage in the console.', guide: 'guides/rbac-sdk' },
      { title: 'Step-by-step integration', text: 'A Node backend and an Angular front end, from registering the app to the first signed-in page.', guide: 'guides/integrating-web-apps' },
      { title: 'Four ways to add an app', text: 'Guided setup with code to copy, pasting SAML metadata, the catalogue of ready-made apps, or the full form. All of them apply the same rules, and none skips a check.', guide: 'guides/adding-apps' },
      { title: 'Every error explained', text: 'Each error code from the APIs and SDKs, what it means and what to do, from sign-in redirects to route guards and shared links.', guide: 'guides/errors' },
      { title: 'Any language', text: 'Python, Java, C# and Go examples with standard OpenID Connect libraries, and a token reference for verifying tokens anywhere.', guide: 'guides/other-languages' },
    ],
  },
  {
    id: 'automation',
    title: 'Software and automation',
    lead: 'Identities for software, and accounts that follow your HR system.',
    features: [
      { title: 'Service accounts', text: 'Identities for scripts and services, with a licence per app like a person and API keys instead of a password. An app that is only an API gets its callers from its own page: add a program and copy its key.', guide: 'guides/service-accounts' },
      { title: 'Machine-to-machine', text: 'Services get tokens of their own to call your APIs, and your APIs check them.', guide: 'guides/machine-to-machine' },
      { title: 'SCIM provisioning', text: 'Create, change and remove accounts from your directory or HR system with SCIM 2.0, and invite people by email.', guide: 'guides/provisioning' },
      { title: 'Accounts in Slack, Jira and other apps', text: 'When people get access to an outside app, geeth.world creates their account there, keeps it up to date, and switches it off when they lose access.', guide: 'guides/automatic-accounts' },
    ],
  },
  {
    id: 'services',
    title: 'Built-in services',
    lead: 'Things every app needs, switched on per app.',
    features: [
      { title: 'Shared links', text: 'Let people share an item with anyone or with named people by email, and take access back at any time, even from a link that was already opened.', guide: 'guides/share-links' },
      { title: 'Payments', text: 'Take payments with Stripe, PayPal, bank accounts through Plaid and Cash App, in a secure window, without card data touching your app.', guide: 'guides/payments' },
      { title: 'Email', text: 'Send email from your apps through SMTP, Amazon SES, SendGrid, Mailgun, Postmark or Resend, from domains you have verified.', guide: 'guides/email' },
      { title: 'Billing', text: 'See your plan and usage, change it, and keep the payment method and billing contacts up to date.', guide: 'guides/billing' },
    ],
  },
  {
    id: 'security',
    title: 'Security and oversight',
    lead: 'See what happens, and find weak spots before others do.',
    features: [
      { title: 'Security scan and attack simulation', text: 'Check a project\'s settings, probe the sites you prove you own, run opt-in attack simulations against your own apps, and track every finding until it is fixed.', guide: 'guides/security-scan' },
      { title: 'Reports and the world map', text: 'Sign-ins by country and city, risky activity, exports and scheduled reports, and exactly what location data is kept.', guide: 'guides/reports' },
      { title: 'Audit log', text: 'Every admin change, and every look at a person\'s details, is recorded in the project\'s audit log.', guide: 'guides/security-policy' },
      { title: 'Your team, with the right roles', text: 'Super admins, app admins and custom console roles. Geeth LLC staff have no standing access; they ask for time-limited access that you see.', guide: 'guides/team-and-admin-roles' },
    ],
  },
];
