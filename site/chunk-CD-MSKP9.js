var e={title:`Service accounts`,html:`<p>A service account is an identity for software, not a person: a backend, a scheduled job or a build
pipeline that needs to call one of your apps. **It works like a user, except that it signs in with API
keys instead of a password.**</p><ul><li>Like a person, it gets access to an app with a <strong>licence</strong> (one licence per app). The licence decides
which permissions it has in that app, and it uses one of the licence's <strong>seats</strong>, so seat limits apply
to it just as they do to people.</li><li>Instead of a password it has <strong>API keys</strong>. The program sends a key to your app's backend, and your app
checks it with geeth.world.</li><li>You can switch it off, or take its licence away, from the console at any time, and the apps notice
within 15 seconds. There is nothing to redeploy.</li></ul><p>Service accounts are not people: they have no password, passkey or two-step sign-in, and they are not in
groups, invitations, sign-up or the My apps list.</p><h2 id="make-one">Make one</h2><ol><li>Open <strong>Service accounts</strong> in the console and choose <strong>New service account</strong>.</li><li>Give it a name and a short description. You become its owner; every account should have one person
who answers for it.</li><li>Open it. Under <strong>Access to apps</strong>, pick a <strong>licence</strong> for each app it should use, then <strong>Save</strong>. This is
the same picker you see on a person's page. If the licence has no seats left, you are told, and nothing
changes.</li></ol><h3 id="or-from-the-apps-page-apis-without-a-frontend">Or from the app's page (APIs without a frontend)</h3><p>An app can be only an API: a backend with no sign-in page, called by programs. Open the app, then
<strong>IAM \u203A API access</strong>, and choose <strong>Add a program</strong>. Give it a name (or pick an existing service account),
a licence in this app and a key lifetime. This makes the service account, gives it the licence, and shows
its first API key once. The same page lists every program that can call the app, with its keys, a
<strong>New key</strong> button, <strong>Revoke</strong> for each key and <strong>Remove</strong> to take its licence in this app away.</p><p>An API-only app needs at least one licence for its callers. Every new app starts with <strong>Full Access</strong>;
you can add others under <strong>IAM \u203A Licences</strong>.</p><h2 id="make-an-api-key">Make an API key</h2><p>On the account's page, choose <strong>New API key</strong>, give it a name (so you know what uses it) and a lifetime.</p><ul><li>The key is shown <strong>once</strong>. Copy it into your secret store straight away. We keep only a hash, so we
cannot show it again.</li><li>A key lasts 90 days by default and at most one year. An account can have up to 10 active keys, so you can
add a new one before the old one expires and then revoke the old one.</li><li>The list shows each key's name, its last four characters, when it was made, when it was last used and
when it expires.</li></ul><p><strong>Revoke</strong> a key when it leaks or is no longer needed. The apps refuse it within 15 seconds.</p><h2 id="use-a-key">Use a key</h2><p>The program sends the key to <strong>your app's backend</strong> in the <code>Authorization</code> header:</p><div class="code"><pre tabindex="0"><code>curl https://your-app.example/api/things \\
  -H &quot;Authorization: Bearer &lt;the API key&gt;&quot;</code></pre><button type="button">Copy</button></div><p>Your backend only needs the geeth.world server package (<code>@geeth/sso-api-ts</code>) set up as usual. It
recognises an API key, has geeth.world check it, and treats the caller as a signed-in user of kind
<code>service</code>: its id, its name, and the permissions and roles its licence gives it <strong>in that app only</strong>.
The permission checks you already use (<code>can()</code>, the route guards of the
<a href="guides/rbac-sdk">permissions package</a>) work unchanged. Use <code>service()</code> to allow only service accounts on a
route, and <code>person()</code> to keep them out of routes meant for people.</p><p>A key is refused when it is wrong, expired or revoked, when the account is switched off, when it belongs
to another organization, or when the account has no licence for that app. If geeth.world cannot be
reached, nobody is let in.</p><p>Your app remembers each answer for up to 15 seconds so it does not ask on every request. That is also the
longest a revoked key keeps working.</p><h2 id="turn-it-off">Turn it off</h2><p><strong>Disable</strong> stops its keys at once (within 15 seconds in the apps); <strong>Delete</strong> removes the account for
good, frees its seats and licences, and cannot be undone.</p><h2 id="accounts-made-before-api-keys">Accounts made before API keys</h2><p>Accounts made earlier keep working exactly as they did:</p><ul><li>Roles given to them directly are still shown (read only) and still count. The console no longer gives
new ones: give a licence instead.</li><li>Secrets and private keys they already have keep working until you remove them or they expire. The
console no longer makes new ones; use API keys. You can still remove the old ones under **Older
credentials**.</li></ul><p>See <a href="guides/machine-to-machine">machine-to-machine access</a> for the older Service app type, which also keeps
working.</p><h2 id="what-it-can-never-do">What it can never do</h2><p>A service account cannot use the console, the admin API, the command line, sign-up or provisioning
endpoints, or any person's account pages. Making, using and revoking keys is recorded in the audit log
(use is noted at most once a minute per key, and a key itself is never written down). The security scan
warns about older secrets close to expiry, accounts unused for 90 days, accounts with
administrator-like roles, and accounts with no owner.</p>`,headings:[{id:`make-one`,text:`Make one`,level:2},{id:`or-from-the-apps-page-apis-without-a-frontend`,text:`Or from the app's page (APIs without a frontend)`,level:3},{id:`make-an-api-key`,text:`Make an API key`,level:2},{id:`use-a-key`,text:`Use a key`,level:2},{id:`turn-it-off`,text:`Turn it off`,level:2},{id:`accounts-made-before-api-keys`,text:`Accounts made before API keys`,level:2},{id:`what-it-can-never-do`,text:`What it can never do`,level:2}],summary:`A service account is an identity for software, not a person: a backend, a scheduled job or a build pipeline that needs to call one of your apps. **It works…`};export{e as default};