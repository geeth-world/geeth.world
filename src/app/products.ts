/**
 * One page per product (/products/<id>): what it is, how it works, what you control and what to know. Written from
 * the customer guides in guru; every claim here has a guide behind it (linked at the bottom of each page). Nothing
 * is invented: no customers, numbers or certifications.
 */
export interface Step { title: string; text: string }
export interface Product {
  id: string;
  /** Short name, for the nav and the cards. */
  name: string;
  /** The page's heading. */
  title: string;
  /** One line under the heading, and the card text. */
  tagline: string;
  /** The search-engine description (about 150 characters). */
  description: string;
  /** Words people search for, used in the page's structured data. */
  keywords: string[];
  intro: string;
  steps: Step[];
  points: Step[];
  /** Short facts about safety and limits. */
  notes: string[];
  guides: { path: string; title: string }[];
  /** A Geeth Theme icon name (findIcon). */
  icon: string;
}

export const PRODUCTS: Product[] = [
  {
    id: 'single-sign-on',
    icon: 'fingerprint',
    name: 'Sign-in and SSO',
    title: 'Sign-in and single sign-on for every app',
    tagline: 'One hosted sign-in for all your apps: passkeys, two-step verification, your brand, and one sign-out.',
    description: 'Hosted sign-in and single sign-on (SSO) for your own apps and SaaS tools: passkeys, MFA, OpenID Connect, OAuth 2.1 and SAML 2.0, with your brand.',
    keywords: ['single sign-on', 'SSO', 'passkeys', 'MFA', 'OpenID Connect', 'OAuth 2.1', 'SAML 2.0', 'hosted login'],
    intro: 'A project has one sign-in. When someone signs in to any app of the project, they are signed in to all of them, and each app receives only its own data: the person\'s roles and permissions in that app, nothing else. Your apps never see a password.',
    steps: [
      { title: 'Register your app', text: 'In the admin console, add your web, mobile, desktop or command-line app, or pick AWS, Microsoft 365, Google Workspace, Salesforce, Slack and others from the catalogue.' },
      { title: 'Send people to sign in', text: 'Your app sends people to the hosted sign-in page, at sso.geeth.world or an address of yours such as login.yourapp.com.' },
      { title: 'They prove who they are', text: 'With a password, a passkey or security key, an authenticator-app code or a phone approval, as your policy asks, or with Google, Microsoft or your company\'s provider.' },
      { title: 'They come back signed in', text: 'Your app gets standard tokens (OpenID Connect) or a SAML assertion. Signing out anywhere signs them out of every app they used.' },
    ],
    points: [
      { title: 'Passkeys and two-step verification', text: 'Turn each method on or off, and require a second step for everyone, for admins, or per app.' },
      { title: 'Your brand', text: 'Your logo, colours, font and wording on the sign-in page, with a preview of the sign-in, error and other pages.' },
      { title: 'Per-app access policy', text: 'Decide per app who may open it and how: for example security keys only, and signing in again every hour, for an admin tool.' },
      { title: 'My apps', text: 'After signing in, people see every app they may open, including bookmarks for apps without single sign-on.' },
      { title: 'Every kind of app', text: 'Web apps, native mobile and desktop apps through the browser, and TVs and command-line tools with a short code.' },
      { title: 'Standards, not lock-in', text: 'OpenID Connect, OAuth 2.1 and SAML 2.0. Any standard library works; the SDKs make it shorter.' },
    ],
    notes: [
      'Tokens stay on your server with the SDK: the browser gets a session cookie, not tokens.',
      'One sign-out reaches every app: server to server for apps that support it, in the browser for the rest.',
      'Not supported in SAML: encrypted assertions and the Artifact binding.',
    ],
    guides: [
      { path: 'guides/getting-started', title: 'Getting started' },
      { path: 'guides/single-sign-on', title: 'Single sign-on and the app catalogue' },
      { path: 'guides/branding', title: 'Your brand on the sign-in page' },
      { path: 'guides/custom-domain', title: 'Your own sign-in address' },
      { path: 'guides/federation', title: 'Google, Microsoft and other providers' },
      { path: 'guides/native-apps', title: 'Mobile, desktop, TV and command-line apps' },
      { path: 'guides/popup-and-embedded-login', title: 'Pop-up and embedded login' },
    ],
  },
  {
    id: 'access-control',
    icon: 'people',
    name: 'Roles and licences',
    title: 'Roles, permissions and licences',
    tagline: 'Decide who can open which app and what they can do in it, and change it while they work.',
    description: 'Role-based access control (RBAC) for your apps: per-app roles and permissions, licences, groups, guests, and where-and-when rules that apply at once.',
    keywords: ['RBAC', 'role-based access control', 'permissions', 'licences', 'authorization', 'access management'],
    intro: 'Every app gets its own roles, built from permissions such as orders.read. Licences switch apps on for people and groups. Your app checks a permission with one call, in the backend and in the browser, and a change in the console reaches every running copy of your app at once.',
    steps: [
      { title: 'Your app reports its resources', text: 'While your app runs, the SDKs report the URLs it serves and the permissions its code checks. They appear in the console by themselves.' },
      { title: 'You map them', text: 'Give each resource read, write, update, delete or owner permissions, or your own, and put them in roles and licences.' },
      { title: 'You give access', text: 'Give licences and roles to people or to groups. Every new app starts with a Full Access licence and an Admin role.' },
      { title: 'Your app checks', text: 'can(\'orders.read\') on a route or in a template. Turn someone off or change their roles, and it takes effect at once.' },
    ],
    points: [
      { title: 'Licences', text: 'A licence switches on apps and gives roles in them, with an end date. Nobody signs in to an app without one.' },
      { title: 'Groups', text: 'Give roles and licences to a group, and everyone who joins it later gets them too.' },
      { title: 'Guests', text: 'Let signed-out visitors do a little, such as fill a cart, under a Guest role you keep small, and keep their work when they sign in.' },
      { title: 'Where and when', text: 'Limit an app to countries, regions and hours, and keep out VPNs and proxies, at sign-in and while people use it.' },
      { title: 'Resources found by themselves', text: 'Every URL your frontend, backend and socket server see is listed by the part that reported it, so nothing is left unprotected by accident.' },
      { title: 'Changes at once', text: 'Sign someone out, turn them off or take a permission away, and every running copy of your app knows within moments.' },
    ],
    notes: [
      'Checks in the browser are for showing and hiding; the real check is on your server, which the SDK does for every request.',
      'Every change to roles, licences and groups is written to the audit log.',
    ],
    guides: [
      { path: 'guides/permissions', title: 'Roles, permissions and groups' },
      { path: 'guides/licences', title: 'Licences' },
      { path: 'guides/resources', title: 'Resources, permissions and the auto-scan' },
      { path: 'guides/rbac-sdk', title: 'Roles and permissions SDK' },
      { path: 'guides/guest-sessions', title: 'Guests, and where and when' },
    ],
  },
  {
    id: 'app-protection',
    icon: 'shield',
    name: 'App protection',
    title: 'Apps that run only when you say so',
    tagline: 'Start keys, a live view of every running copy, kill and auto-shutdown, and security updates that happen.',
    description: 'Protect your app servers: start keys from the console, a live view of every running copy, remote kill, auto-shutdown and forced SDK security updates.',
    keywords: ['app protection', 'start keys', 'runtime security', 'kill switch', 'SDK security updates'],
    intro: 'A copy of your app that someone took with them is useless: your app server starts only with a key from the console, every running copy shows up live, and you can stop any of them at once. If geeth.world cannot be reached, your app refuses to run unchecked.',
    steps: [
      { title: 'Make a start key', text: 'In the console, make a key for your frontend, backend or socket server: one-time, or reusable for many copies, with an end date and how often its credential rotates.' },
      { title: 'Start your app with it', text: 'The SDK trades the key for a credential when your app starts. Without a valid key, it does not start.' },
      { title: 'Watch it live', text: 'Each running copy appears in the console: where it runs, its SDK version, its log lines, the routes it serves and the permission checks it makes.' },
      { title: 'Stop it when you need to', text: 'Kill a copy at once, or let it shut itself down when its credential ends.' },
    ],
    points: [
      { title: 'Start keys', text: 'One-time or reusable, with a maximum number of uses, an end date, and fixed or rotating credentials.' },
      { title: 'Live view', text: 'Every copy of every part of your app, with logs, visits and permission checks as they happen.' },
      { title: 'Kill', text: 'Stop one copy, or every copy, from the console. It reaches the app at once.' },
      { title: 'Auto-shutdown', text: 'A copy shuts itself down when its credential ends, even if nobody remembers to stop it.' },
      { title: 'Security updates that happen', text: 'When an SDK gets a security fix, you are told in the console and by email, with a deadline; after it, outdated apps are stopped.' },
    ],
    notes: [
      'Visits are sent as route shapes (/orders/%), never with the real ids. Permission checks carry a user id, never an email address.',
      'When geeth.world cannot be reached, the app shows people that sign-in is unavailable instead of running without checks.',
    ],
    guides: [
      { path: 'guides/starting-apps', title: 'Starting your app with a start key' },
      { path: 'guides/live-runtime', title: 'Running apps: Live, kill and auto-shutdown' },
      { path: 'guides/sdk-updates', title: 'Security updates to the SDKs' },
    ],
  },
  {
    id: 'shared-links',
    icon: 'share',
    name: 'Shared links',
    title: 'Shared links you can take back',
    tagline: 'Let people share a document, report or chat with anyone or with named people, and revoke it at any time.',
    description: 'Secure share links for your app: share an item publicly, with named email addresses or with one-time codes, snapshot or live, and revoke access at any time.',
    keywords: ['secure share links', 'link sharing', 'revoke access', 'one-time passcode', 'document sharing'],
    intro: 'Shared lets a person in your app share one item, such as a chat, a report or a document, with someone else. Each link carries permissions, like your app\'s roles, and an admin can change or revoke it later in the console without touching your app.',
    steps: [
      { title: 'Someone shares an item', text: 'Your app calls the SDK to make a link for the item, choosing how it opens and what it allows.' },
      { title: 'The link opens one of three ways', text: 'Public for anyone with the link; Email for signed-in people on a list; or Code, where people on the list get a six-digit code by email and need no account.' },
      { title: 'Snapshot or live', text: 'By default the content is frozen when the link is made; your app can share the item as it is now instead.' },
      { title: 'Take it back', text: 'Revoke a link, or take permissions away, from your app or the console. It stops working at once.' },
    ],
    points: [
      { title: 'Permissions on every link', text: 'A link allows only what you gave it, and a person can only share permissions they hold themselves.' },
      { title: 'Admin control', text: 'See every shared item, who shared it and with whom, and revoke or narrow any of them.' },
      { title: 'Rules per way of opening', text: 'Turn public, email or code links on or off for the whole project in the security policy.' },
      { title: 'Reports', text: 'Active and public links, and views by country, in the reports.' },
    ],
    notes: [
      'A link stops when it expires, is revoked, its creator is suspended or deleted, or its app is removed.',
      'Every change to a shared item is written to the audit log.',
      'Install @geeth/sso-secure-share-ts to use only this part, on your server and in Angular.',
    ],
    guides: [
      { path: 'guides/share-links', title: 'Shared links' },
      { path: 'guides/sso-sdk', title: 'Sign-in SDK' },
    ],
  },
  {
    id: 'email',
    icon: 'mail',
    name: 'Email',
    title: 'Email for your apps, without mail code',
    tagline: 'Send email from your apps through the mail service you already use, with unsubscribe and bounces handled.',
    description: 'Transactional email for your apps through SMTP, Amazon SES, SendGrid, Mailgun, Postmark or Resend, with verified domains, unsubscribe and bounce handling.',
    keywords: ['transactional email', 'email API', 'Amazon SES', 'SendGrid', 'Mailgun', 'Postmark', 'Resend', 'SMTP'],
    intro: 'Your apps can send email without you writing any mail code. Register the mail service you already have in the admin console, verify your sending domain, and your app\'s server sends with one call.',
    steps: [
      { title: 'Register a mail service', text: 'SMTP, Amazon SES, SendGrid, Mailgun, Postmark or Resend. You can register several; if one fails, the next is tried.' },
      { title: 'Verify your domain', text: 'Mail goes out from domains you have verified.' },
      { title: 'Send from your server', text: 'Your app calls sso.mail.send with the recipient, subject and text or HTML. Nothing in the browser can send mail.' },
      { title: 'Follow what happened', text: 'The Messages tab shows who each message went to and whether it was sent, delivered, bounced or reported as spam.' },
    ],
    points: [
      { title: 'Unsubscribe built in', text: 'Every message has an unsubscribe link and the one-click unsubscribe header.' },
      { title: 'Suppression list', text: 'People who unsubscribe, addresses that bounce and spam reports are kept off your sends.' },
      { title: 'Sending limits', text: 'Each app has limits per minute and per day, which you can change.' },
      { title: 'Warnings in the console', text: 'In red when a mail service rejects your keys or its reports stop, in yellow when an app has email on but no working mailer.' },
    ],
    notes: [
      'We never keep the text of your messages: only who they went to, the subject, the app and how they went.',
      'If geeth.world sign-in is unreachable, email is paused rather than sent without checks.',
    ],
    guides: [{ path: 'guides/email', title: 'Email' }],
  },
  {
    id: 'payments',
    icon: 'credit-card',
    name: 'Payments',
    title: 'Payments in a secure window',
    tagline: 'Take payments with Stripe, PayPal, Plaid and Cash App Pay, without card details touching your app.',
    description: 'Take payments in your app with Stripe, PayPal, bank payments through Plaid and Cash App Pay, in a secure window, with refunds and an audit trail.',
    keywords: ['payments', 'Stripe', 'PayPal', 'Plaid', 'Cash App Pay', 'checkout', 'refunds'],
    intro: 'Your apps can take payments without you writing any payment code. Connect the providers you want in the admin console; people enter their card or bank details on the provider\'s own page or Plaid\'s secure window, never in your app.',
    steps: [
      { title: 'Connect a provider', text: 'Stripe for cards, PayPal, Plaid to pay by bank transfer, and Cash App Pay. Nothing is connected by default.' },
      { title: 'Your server sets the amount', text: 'Your app\'s server asks for a payment with the amount. The browser never sets a price.' },
      { title: 'People pay securely', text: 'They pay on the provider\'s page or in a secure window, then come back to your app.' },
      { title: 'See and refund', text: 'The Payments tab lists every payment; refunds ask you to confirm again and are recorded in the audit log.' },
    ],
    points: [
      { title: 'No card data in your app', text: 'Card numbers and bank logins never reach your app or geeth.world.' },
      { title: 'No double charges', text: 'Each payment request carries a unique key, so paying twice by accident is prevented.' },
      { title: 'Per-app control', text: 'Super admins manage payments for the organization, app admins for their own apps.' },
      { title: 'Warnings in the console', text: 'When a provider rejects your keys or its notifications stop arriving.' },
    ],
    notes: [
      'If geeth.world sign-in is unreachable, payments are paused rather than skipped.',
      'Install @geeth/sso-secure-payments-ts to send people to pay from your app.',
    ],
    guides: [{ path: 'guides/payments', title: 'Payments' }],
  },
  {
    id: 'automation',
    icon: 'robot',
    name: 'Provisioning',
    title: 'Provisioning, service accounts and machine-to-machine',
    tagline: 'Accounts that follow your HR system, and identities for scripts and services.',
    description: 'SCIM 2.0 provisioning from Microsoft Entra ID and Okta, invitations, accounts created in Slack and Jira, service accounts with API keys, and machine-to-machine tokens.',
    keywords: ['SCIM provisioning', 'user provisioning', 'service accounts', 'machine-to-machine', 'API keys', 'Entra ID', 'Okta'],
    intro: 'People join, move and leave; your apps should keep up without anyone typing. geeth.world takes accounts from your directory with SCIM, creates them in the outside apps people get, and gives your scripts and services identities of their own.',
    steps: [
      { title: 'Connect your directory', text: 'Make a SCIM token and connect Microsoft Entra ID, Okta or your HR system, or invite people by email.' },
      { title: 'Accounts follow it', text: 'People are created, changed and turned off as your directory says, and their groups bring their licences.' },
      { title: 'Outside apps too', text: 'When someone gets access to Slack, Jira and other apps, their account there is created, and removed when access ends.' },
      { title: 'Software gets its own identity', text: 'Service accounts with API keys, and machine-to-machine tokens for services that call your APIs.' },
    ],
    points: [
      { title: 'SCIM 2.0', text: 'Users, flat groups and profile attributes such as department, kept in step with your directory.' },
      { title: 'Invitations', text: 'Invite people by email when there is no directory.' },
      { title: 'Service accounts', text: 'A licence per app, like a person, and API keys instead of a password.' },
      { title: 'Machine-to-machine', text: 'Services get tokens to call your APIs, and your APIs check them.' },
    ],
    notes: ['Provisioned people are created without a password: they sign in with your company\'s provider, or set one with Forgot password.'],
    guides: [
      { path: 'guides/provisioning', title: 'User provisioning and invitations' },
      { path: 'guides/automatic-accounts', title: 'Accounts in Slack, Jira and other apps' },
      { path: 'guides/service-accounts', title: 'Service accounts' },
      { path: 'guides/machine-to-machine', title: 'Machine-to-machine' },
    ],
  },
  {
    id: 'security',
    icon: 'chart',
    name: 'Security and reports',
    title: 'Security scans, reports and the audit log',
    tagline: 'Check your settings and your sites, see who signs in from where, and keep a record of every change.',
    description: 'Security scans and attack simulation for your sites, sign-in reports with a world map and risky activity, and an audit log of every admin change.',
    keywords: ['security scan', 'attack simulation', 'audit log', 'sign-in reports', 'impossible travel', 'security posture'],
    intro: 'See how safe a project is and what is happening in it. The security scan checks your settings and the sites you prove you own; the reports show sign-ins by place and risky activity; the audit log records every admin change.',
    steps: [
      { title: 'Run a scan', text: 'Check the project\'s settings, probe your verified sites for HTTPS, headers, cookies, CORS and open redirects, or run opt-in attack simulations, on demand or on a schedule.' },
      { title: 'Read the report', text: 'A score and verdict, findings by attack family with how to fix each, and the trend over time. Download it as Markdown or JSON.' },
      { title: 'Watch sign-ins', text: 'Sign-ins by country and city on a world map, failures, devices, and risky activity such as a new country or impossible travel.' },
      { title: 'Keep the record', text: 'Every admin change, and every look at a person\'s details, is in the audit log, with scheduled reports and exports.' },
    ],
    points: [
      { title: 'Domain checks', text: 'External checks run only against domains you have verified.' },
      { title: 'Risky activity', text: 'A new country for a person, or two places too far apart for the time between them.' },
      { title: 'Your team, with the right roles', text: 'Super admins, app admins and custom console roles.' },
      { title: 'No standing staff access', text: 'Geeth LLC staff have no standing access to your project.' },
    ],
    notes: ['Location is taken from the IP address at city level; the reports guide says exactly what is kept and for how long.'],
    guides: [
      { path: 'guides/security-scan', title: 'Security scan' },
      { path: 'guides/reports', title: 'Reports and the world map' },
      { path: 'guides/team-and-admin-roles', title: 'Your team and admin roles' },
      { path: 'guides/security-policy', title: 'Security policy' },
    ],
  },
  {
    id: 'developers',
    icon: 'code',
    name: 'SDKs and APIs',
    title: 'SDKs and APIs for developers',
    tagline: 'A few lines to add sign-in, permissions and live connections to a Node backend and any web front end.',
    description: 'Sign-in and RBAC SDKs for Node and Express, Angular, React and plain JavaScript, WebSocket and Socket.IO tickets, plus OpenID Connect examples for Python, Java, C# and Go.',
    keywords: ['SSO SDK', 'authentication SDK', 'Node.js', 'Express', 'Angular', 'React', 'WebSocket authentication', 'OpenID Connect'],
    intro: 'The SDKs handle the sign-in flow, sessions, token refresh and permission checks, so your app stays short. They keep tokens on your server, check every request, and refuse to run without their settings.',
    steps: [
      { title: 'Install', text: 'npm install the sign-in SDK on your backend and the browser package in your front end.' },
      { title: 'Configure', text: 'A few settings from the console in your environment: issuer, client id and secret, start key.' },
      { title: 'Protect', text: 'Add the middleware; every request is checked, and can() guards routes and templates.' },
      { title: 'Ship', text: 'Follow the step-by-step guide from registering the app to the first signed-in page.' },
    ],
    points: [
      { title: 'Sign-in SDK', text: 'Backend sign-in with tokens kept out of the browser, and a framework-agnostic browser package with Angular, React and plain JavaScript examples.' },
      { title: 'Roles and permissions SDK', text: 'can() in the backend and the browser, from the permissions you set in the console.' },
      { title: 'Live connections', text: 'WebSocket and Socket.IO servers check who connects with one-time tickets.' },
      { title: 'Any language', text: 'Python, Java, C# and Go examples with standard OpenID Connect libraries, and a token and protocol reference.' },
    ],
    notes: ['The SDKs report their version when your app starts, so you hear about security fixes that apply to you.'],
    guides: [
      { path: 'guides/developers', title: 'For developers' },
      { path: 'guides/integrating-web-apps', title: 'Integrating a web app' },
      { path: 'guides/sso-sdk', title: 'Sign-in SDK' },
      { path: 'guides/rbac-sdk', title: 'Roles and permissions SDK' },
      { path: 'guides/websockets', title: 'WebSockets and Socket.IO' },
      { path: 'guides/other-languages', title: 'Other languages' },
      { path: 'guides/token-reference', title: 'Token reference' },
    ],
  },
];

export const PRODUCT_IDS = PRODUCTS.map((product) => product.id);
export const productOf = (id: string): Product | undefined => PRODUCTS.find((product) => product.id === id);
