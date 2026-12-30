var s={title:`WebSockets and Socket.IO`,html:`<p>Add sign-in to live connections (chat, dashboards, notifications) with <code>@geeth/sso-socket-ts</code>. It builds on
<a href="guides/integrating-web-apps"><code>@geeth/sso-api-ts</code></a>, works with any WebSocket server (<code>ws</code>, uWebSockets.js, Socket.IO, a plain Node <code>upgrade</code>
handler) and has no dependencies of its own. Plain JavaScript: <code>@geeth/sso-socket-js</code> with <code>@geeth/sso-api-js</code>.</p><div class="code"><pre tabindex="0"><code>npm install @geeth/sso-socket-ts @geeth/sso-api-ts</code></pre><button type="button">Copy</button></div><h2 id="how-it-works">How it works</h2><ol><li>The page asks your backend for a <strong>ticket</strong>: <code>POST /auth/socket-ticket</code> with the session cookie. It is refused for other sites,
needs a signed-in person and is rate-limited.</li><li>The page opens the socket with the ticket. A ticket lasts 30 seconds, works once and only from the page that asked for it.</li><li>The server checks the page's Origin against your allowlist (this stops other sites from using a visitor's cookie to open sockets),
then the ticket (or the session cookie, or an API token for machines).</li><li>Every few seconds the server checks that the session is still valid. When the person signs out, is revoked, expires or is signed out
for inactivity, the socket is closed.</li><li>Each message type can require a permission, with the same wildcards as everywhere else (<code>chat.*</code>). Check it with <code>hasAllPermissions(identity.permissions, [...])</code> from the <a href="guides/rbac-sdk">Roles and permissions SDK</a>; the socket package's own <code>auth.can()</code> and <code>auth.messages()</code> still work but are deprecated.</li></ol><p>Close codes: <strong>4401</strong> not signed in or the session ended (send the person to sign in), <strong>4403</strong> not allowed, <strong>4503</strong> geeth.world cannot be reached. If geeth.world can't be reached, your app shows a service-unavailable page and lets nobody in until it's back: the ticket route answers <code>503 sso_unavailable</code>, new sockets are refused, and open ones are closed with 4503 within about a second. The browser client reconnects by itself, and nobody is sent to sign in for it.</p><h2 id="plain-websocket-ws">Plain WebSocket (<code>ws</code>)</h2><div class="code"><pre tabindex="0"><code><span class="word">import</span> { createServer } <span class="word">from</span> <span class="text">'node:http'</span>;
<span class="word">import</span> { WebSocketServer } <span class="word">from</span> <span class="text">'ws'</span>;
<span class="word">import</span> { createSocketAuth } <span class="word">from</span> <span class="text">'@geeth/sso-socket-ts/server'</span>;

<span class="word">const</span> sockets = createSocketAuth(sso, { allowedOrigins: [<span class="text">'https://your.app'</span>] });
<span class="word">const</span> messages = sockets.messages({ <span class="text">'chat.send'</span>: <span class="text">'chat.write'</span>, <span class="text">'admin.*'</span>: <span class="text">'admin.manage'</span> });

<span class="word">const</span> server = createServer(<span class="word">async</span> (req, res) =&gt; {
  <span class="word">if</span> (<span class="word">await</span> sockets.handle(req, res)) <span class="word">return</span>;       <span class="note">// POST /auth/socket-ticket</span>
  /* your app */
});
<span class="word">const</span> wss = <span class="word">new</span> WebSocketServer({ noServer: <span class="word">true</span> });
server.on(<span class="text">'upgrade'</span>, (req, socket, head) =&gt;
  void sockets.upgrade(req, socket, (identity) =&gt;
    wss.handleUpgrade(req, socket, head, (ws) =&gt; {
      ws.on(<span class="text">'close'</span>, sockets.attach(identity, ws));
      ws.on(<span class="text">'message'</span>, (raw) =&gt; {
        <span class="word">const</span> msg = JSON.parse(String(raw));
        <span class="word">const</span> verdict = messages.check(identity, msg.<span class="word">type</span>);
        <span class="word">if</span> (!verdict.ok) <span class="word">return</span> ws.close(verdict.code, verdict.reason);
        <span class="note">// handle msg for identity.sub</span>
      });
    })));</code></pre><button type="button">Copy</button></div><div class="code"><pre tabindex="0"><code><span class="note">// the page</span>
<span class="word">import</span> { connectSocket } <span class="word">from</span> <span class="text">'@geeth/sso-socket-ts/client'</span>;

<span class="word">const</span> socket = connectSocket({
  url: <span class="text">'wss://your.app/socket'</span>,
  onMessage: (data) =&gt; render(data),
  onUnauthenticated: ({ returnTo }) =&gt; (location.href = <span class="text">\`/auth/login?returnTo=\${encodeURIComponent(returnTo)}\`</span>), <span class="note">// comes back to this page</span>
});</code></pre><button type="button">Copy</button></div><p>The client fetches a fresh ticket for every connection, reconnects with backoff, and stops (calling <code>onUnauthenticated</code>) on 4401.</p><h2 id="socketio">Socket.IO</h2><div class="code"><pre tabindex="0"><code><span class="note">// server</span>
<span class="word">import</span> { ssoSocketIo, ssoSocketIoEvents } <span class="word">from</span> <span class="text">'@geeth/sso-socket-ts/socket.io'</span>;

io.use(ssoSocketIo(sockets));                          <span class="note">// or io.of('/x').use(...)</span>
io.on(<span class="text">'connection'</span>, (socket) =&gt; {
  socket.data.sso;                                     <span class="note">// the user, with permissions</span>
  socket.use(ssoSocketIoEvents(sockets.messages({ <span class="text">'chat:send'</span>: <span class="text">'chat.write'</span> }), socket));
});

<span class="note">// the page</span>
<span class="word">import</span> { onSsoSignedOut, ssoSocketIoAuth, ssoSocketIoErrors } <span class="word">from</span> <span class="text">'@geeth/sso-socket-ts/socket.io-client'</span>;

<span class="word">const</span> socket = io(<span class="text">'https://your.app'</span>, { withCredentials: <span class="word">true</span>, auth: ssoSocketIoAuth() });
socket.on(<span class="text">'connect_error'</span>, ssoSocketIoErrors({ onUnauthenticated: ({ returnTo }) =&gt; (location.href = <span class="text">\`/auth/login?returnTo=\${encodeURIComponent(returnTo)}\`</span>) }));
onSsoSignedOut(socket, () =&gt; (location.href = <span class="text">'/auth/login'</span>));</code></pre><button type="button">Copy</button></div><p>A refused connection or event gives the page <code>err.data.code</code> <strong>401</strong> (sign in again) or <strong>403</strong> (not allowed). Socket.IO has no
close codes, so when a session ends the server emits the <strong><code>sso:signed-out</code></strong> event (<code>{ code: 4401, reason }</code>) and then disconnects.</p><h2 id="running-several-servers">Running several servers</h2><p>Give <code>createSocketAuth</code> a shared <code>ticketStore</code> (any object with <code>put(hash, binding, ttlSeconds)</code> and an atomic <code>take(hash)</code>, for
example on MongoDB <code>findOneAndDelete</code>), so a ticket issued by one server can be redeemed once on another. Permissions on a connected
socket follow the session at each check (every 15 seconds by default, <code>recheckSeconds</code>).</p>`,headings:[{id:`how-it-works`,text:`How it works`,level:2},{id:`plain-websocket-ws`,text:`Plain WebSocket (ws)`,level:2},{id:`socketio`,text:`Socket.IO`,level:2},{id:`running-several-servers`,text:`Running several servers`,level:2}],summary:`Add sign-in to live connections (chat, dashboards, notifications) with @geeth/sso-socket-ts. It builds on @geeth/sso-api-ts, works with any WebSocket server…`};export{s as default};