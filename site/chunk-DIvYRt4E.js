var e={title:`Machine-to-machine access`,html:`<p>How a service (a job, a microservice, a script) calls your APIs with its own identity and no user,
and how your APIs check the tokens they receive.</p><p>For new services, use a <a href="guides/service-accounts">service account</a>: it has an owner, expiring secrets, and private-key sign-in. The Service app type below keeps working.</p><h2 id="the-idea">The idea</h2><p>A <strong>service</strong> is an app registered with the kind <strong>Service</strong>. It has a client id and a secret, no
users, no redirect URLs and no scopes. Instead of scopes it holds <strong>roles in other apps</strong>, just as
a person does:</p><div class="code"><pre tabindex="0"><code>Billing job (service)  -- holds role &quot;reader&quot; in --&gt; Orders API (app)
        |
        +-- POST /token  grant_type=client_credentials, audience=orders-api  --&gt; token --&gt; GET /orders</code></pre><button type="button">Copy</button></div><h2 id="backends-an-apps-apis">Backends: an app's APIs</h2><p>An app can have <strong>backends</strong>: the APIs or microservices behind its frontends. Each backend has:</p><ul><li>an <strong>API identifier</strong> (its audience), such as <code>https://api.example.com/orders</code>. It must be unique
across geeth.world; it never has to resolve;</li><li>the <strong>scopes</strong> it accepts (optional);</li><li><strong>Require DPoP</strong>: tokens are issued only with a DPoP proof;</li><li>an <strong>access-token lifetime</strong>, from 5 minutes up to the project's own lifetime;</li><li><strong>Calls other APIs as itself</strong>: the backend gets a secret and can call its sibling backends or
other apps' APIs.</li></ul><p>Roles and permissions belong to the <strong>app</strong>, not to a single frontend or backend.</p><h2 id="1-register-the-api-and-give-it-roles">1. Register the API and give it roles</h2><p>The API the service calls must be a backend of an app in the same project, with the app's
permissions and roles. On the app's <strong>Permissions</strong> card add, say, a permission <code>orders.read</code> and a
role <strong>Reader</strong> that grants it. See <a href="guides/permissions">Permissions, roles, groups and licences</a>.</p><h2 id="2-register-the-service">2. Register the service</h2><p>In the <a href="https://admin.geeth.world">admin console</a>: <strong>Apps</strong>, <strong>Register an app</strong>, <strong>Service</strong>. Give
it a name and <strong>copy the secret</strong> (<code>sso_cs_...</code>): it is shown once. Keep it in the service's
environment, never in code.</p><p>On the service's page, the <strong>Service access</strong> card lists the other apps of the project. Tick the
roles it should hold in each and save. The change is audited and applies to the service's next
token.</p><h2 id="3-get-a-token">3. Get a token</h2><div class="code"><pre tabindex="0"><code>POST https://sso-api.geeth.world/token
Authorization: Basic base64(client_id:client_secret)
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&amp;audience=orders-api</code></pre><button type="button">Copy</button></div><div class="code"><pre tabindex="0"><code>{ <span class="text">&quot;access_token&quot;</span>: <span class="text">&quot;eyJ...&quot;</span>, <span class="text">&quot;token_type&quot;</span>: <span class="text">&quot;Bearer&quot;</span>, <span class="text">&quot;expires_in&quot;</span>: <span class="number">600</span> }</code></pre><button type="button">Copy</button></div><ul><li><code>audience</code> is required: a backend's API identifier, or the client id of the app the token is for.
A token is good for one API.</li><li>The service gets the roles it holds in the target app. <code>scope</code> is refused: a service gets roles,
not scopes.</li><li>There is no refresh token and no ID token: ask again when the token is about to expire.</li><li>Send a DPoP proof to get a DPoP-bound token. Services registered to bind tokens to the app's key
must.</li><li>Every token issued is audited.</li></ul><p>With Node, <code>createServiceClient</code> does this for you, caches tokens until shortly before they expire
and retries once on a <code>401</code>:</p><div class="code"><pre tabindex="0"><code><span class="word">import</span> { createServiceClient } <span class="word">from</span> <span class="text">'@geeth/sso-api-ts'</span>;

<span class="word">const</span> service = createServiceClient({
  issuer: <span class="text">'https://sso-api.geeth.world'</span>,
  clientId: <span class="text">'billing-job'</span>,
  clientSecret: process.env.GTW_SSO_CLIENT_SECRET!,
  audience: <span class="text">'orders-api'</span>,
});

<span class="word">const</span> res = <span class="word">await</span> service.fetch(<span class="text">'https://orders.example.com/orders'</span>);   <span class="note">// token added for you</span></code></pre><button type="button">Copy</button></div><h2 id="4-check-the-token-in-the-api">4. Check the token in the API</h2><p>Each backend checks tokens for its own audience, so a token for the catalog is refused by the orders
service. The check is local, against geeth.world's cached signing keys, with no call per request:</p><div class="code"><pre tabindex="0"><code><span class="word">import</span> { createTokenVerifier } <span class="word">from</span> <span class="text">'@geeth/sso-api-ts'</span>;
<span class="word">import</span> { hasPermission } <span class="word">from</span> <span class="text">'@geeth/sso-rbac-api-ts'</span>;

<span class="word">const</span> verifier = createTokenVerifier({
  issuer: <span class="text">'https://sso-api.geeth.world'</span>,
  audience: <span class="text">'https://api.shop.example/orders'</span>,
  publicUrl: <span class="text">'https://orders.example.com'</span>,
});

<span class="word">const</span> token = <span class="word">await</span> verifier.verify(req);      <span class="note">// signature, issuer, audience, expiry, DPoP</span>
<span class="word">if</span> (!hasPermission(token.permissions, <span class="text">'orders.read'</span>)) { /* answer <span class="number">403</span> */ }
<span class="word">const</span> isService = token[<span class="text">'gty'</span>] === <span class="text">'client_credentials'</span>;</code></pre><button type="button">Copy</button></div><p>Or, as middleware, <code>app.use(rbac({ verifier }))</code> and then <code>can('orders.read')</code> (see the <a href="guides/rbac-sdk#service-accounts">Roles and permissions SDK</a>); <code>verifier.requirePermission()</code> still works but is deprecated. With several instances of one API,
pass a <code>replayStore</code> so a DPoP proof replayed to another instance is refused too.</p><h2 id="admin-api-keys">Admin API keys</h2><p>Scripts that manage geeth.world itself (adding users, registering apps) use an <strong>admin API key</strong>
(<code>Authorization: Bearer sso_ak_live_...</code>) instead of a service. Keys are made by Geeth LLC platform
owners, so contact Geeth LLC if you need one.</p><ul><li>A key acts as an Admin or Viewer in the projects it names, and no further.</li><li>A key can never manage the team or API keys, or create projects.</li><li>Every change made with a key is in the audit log under the key's name.</li><li>Keys can expire (90 days unless set otherwise) and can be revoked at once.</li></ul><h2 id="checklist">Checklist</h2><ul><li>The API is registered as a backend with an identifier, and its roles are defined.</li><li>The service is registered, holds the roles it needs on <strong>Service access</strong>, and its secret is kept
out of code.</li><li>The API checks the audience and permissions of every token.</li></ul>`,headings:[{id:`the-idea`,text:`The idea`,level:2},{id:`backends-an-apps-apis`,text:`Backends: an app's APIs`,level:2},{id:`1-register-the-api-and-give-it-roles`,text:`1. Register the API and give it roles`,level:2},{id:`2-register-the-service`,text:`2. Register the service`,level:2},{id:`3-get-a-token`,text:`3. Get a token`,level:2},{id:`4-check-the-token-in-the-api`,text:`4. Check the token in the API`,level:2},{id:`admin-api-keys`,text:`Admin API keys`,level:2},{id:`checklist`,text:`Checklist`,level:2}],summary:`How a service (a job, a microservice, a script) calls your APIs with its own identity and no user, and how your APIs check the tokens they receive.`};export{e as default};