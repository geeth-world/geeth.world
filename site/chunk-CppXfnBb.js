var s={title:`Other languages`,html:`<p>Short examples for checking a geeth.world access token and a permission in Python, Java, C# and Go. <strong>These are examples, not an official SDK</strong>: they are documentation, not packages. Use the JWT or OpenID Connect library you already trust and follow the <a href="guides/token-reference#verifying-a-token">token reference</a>.</p><p>All values (issuer, audience, names) are made up. The same checks apply in every language:</p><ol><li>Fetch the keys from <code>https://sso-api.geeth.world/.well-known/jwks.json</code> and cache them.</li><li>Allow only <code>ES256</code> and <code>EdDSA</code>. Check the signature, <code>iss</code>, <code>aud</code> and <code>exp</code> (30 seconds of clock skew).</li><li>Read <code>permissions</code> and apply the wildcard rule: <code>x.*</code> covers everything below <code>x</code>, <code>*</code> covers all, a check names one concrete permission.</li></ol><p><strong>On this page:</strong> <a href="guides/other-languages#python">Python</a> \xB7 <a href="guides/other-languages#java">Java</a> \xB7 <a href="guides/other-languages#c">C#</a> \xB7 <a href="guides/other-languages#go">Go</a></p><h2 id="python">Python</h2><p>Using PyJWT (<code>pip install &quot;pyjwt[crypto]&quot;</code>).</p><div class="code"><pre tabindex="0"><code><span class="word">import</span> re
<span class="word">import</span> jwt  <span class="note"># PyJWT</span>

ISSUER = <span class="text">&quot;https://sso-api.geeth.world&quot;</span>
AUDIENCE = <span class="text">&quot;https://api.example.com/orders&quot;</span>
jwks = jwt.PyJWKClient(f<span class="text">&quot;{ISSUER}/.well-known/jwks.json&quot;</span>, cache_keys=True)
NAME = re.compile(r<span class="text">&quot;^[a-z][a-z0-9_-]*(\\.[a-z][a-z0-9_-]*){0,7}$&quot;</span>)

<span class="word">def</span> verify(token: str) -&gt; dict:
    key = jwks.get_signing_key_from_jwt(token).key
    claims = jwt.decode(token, key, algorithms=[<span class="text">&quot;ES256&quot;</span>, <span class="text">&quot;EdDSA&quot;</span>], audience=AUDIENCE,
                        issuer=ISSUER, leeway=<span class="number">30</span>, options={<span class="text">&quot;require&quot;</span>: [<span class="text">&quot;exp&quot;</span>, <span class="text">&quot;iss&quot;</span>, <span class="text">&quot;aud&quot;</span>]})
    <span class="word">return</span> claims

<span class="word">def</span> has_permission(grants, required: str) -&gt; bool:
    <span class="word">if</span> len(required) &gt; <span class="number">128</span> or not NAME.match(required):
        <span class="word">return</span> False
    <span class="word">return</span> any(g <span class="word">in</span> (<span class="text">&quot;*&quot;</span>, required) or (g.endswith(<span class="text">&quot;.*&quot;</span>) and required.startswith(g[:-<span class="number">1</span>])) <span class="word">for</span> g <span class="word">in</span> grants)

claims = verify(bearer_token)
<span class="word">if</span> not has_permission(claims.get(<span class="text">&quot;permissions&quot;</span>, []), <span class="text">&quot;orders.read&quot;</span>):
    ...  <span class="note"># answer 403 {&quot;error&quot;: &quot;insufficient_permission&quot;}</span></code></pre><button type="button">Copy</button></div><h2 id="java">Java</h2><p>Using Nimbus JOSE + JWT.</p><div class="code"><pre tabindex="0"><code><span class="word">import</span> com.nimbusds.jose.JWSAlgorithm;
<span class="word">import</span> com.nimbusds.jose.proc.JWSVerificationKeySelector;
<span class="word">import</span> com.nimbusds.jose.jwk.source.JWKSourceBuilder;
<span class="word">import</span> com.nimbusds.jwt.JWTClaimsSet;
<span class="word">import</span> com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
<span class="word">import</span> com.nimbusds.jwt.proc.DefaultJWTProcessor;
<span class="word">import</span> java.net.URI;
<span class="word">import</span> java.util.List;
<span class="word">import</span> java.util.regex.Pattern;

public <span class="word">class</span> Tokens {
  static final String ISSUER = <span class="text">&quot;https://sso-api.geeth.world&quot;</span>;
  static final Pattern NAME = Pattern.compile(<span class="text">&quot;^[a-z][a-z0-9_-]*(\\\\.[a-z][a-z0-9_-]*){0,7}$&quot;</span>);
  final DefaultJWTProcessor&lt;com.nimbusds.jose.proc.SecurityContext&gt; processor = <span class="word">new</span> DefaultJWTProcessor&lt;&gt;();

  Tokens() throws Exception {
    var source = JWKSourceBuilder.create(URI.create(ISSUER + <span class="text">&quot;/.well-known/jwks.json&quot;</span>).toURL()).build(); <span class="note">// cached</span>
    processor.setJWSKeySelector(<span class="word">new</span> JWSVerificationKeySelector&lt;&gt;(JWSAlgorithm.ES256, source));
    processor.setJWTClaimsSetVerifier(<span class="word">new</span> DefaultJWTClaimsVerifier&lt;&gt;(
        <span class="text">&quot;https://api.example.com/orders&quot;</span>,
        <span class="word">new</span> JWTClaimsSet.Builder().issuer(ISSUER).build(),
        java.util.Set.of(<span class="text">&quot;exp&quot;</span>, <span class="text">&quot;iss&quot;</span>, <span class="text">&quot;aud&quot;</span>)));
  }

  JWTClaimsSet verify(String token) throws Exception { <span class="word">return</span> processor.process(token, <span class="word">null</span>); }

  static boolean hasPermission(List&lt;String&gt; grants, String required) {
    <span class="word">if</span> (required.length() &gt; <span class="number">128</span> || !NAME.matcher(required).matches()) <span class="word">return</span> <span class="word">false</span>;
    <span class="word">return</span> grants.stream().anyMatch(g -&gt; g.equals(<span class="text">&quot;*&quot;</span>) || g.equals(required)
        || (g.endsWith(<span class="text">&quot;.*&quot;</span>) &amp;&amp; required.startsWith(g.substring(<span class="number">0</span>, g.length() - <span class="number">1</span>))));
  }
}</code></pre><button type="button">Copy</button></div><h2 id="c">C#</h2><p>Using <code>Microsoft.IdentityModel.Protocols.OpenIdConnect</code> (keys come from discovery and are cached).</p><div class="code"><pre tabindex="0"><code>using System.IdentityModel.Tokens.Jwt;
using System.Text.RegularExpressions;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

<span class="word">const</span> string Issuer = <span class="text">&quot;https://sso-api.geeth.world&quot;</span>;
var config = <span class="word">new</span> ConfigurationManager&lt;OpenIdConnectConfiguration&gt;(
    $<span class="text">&quot;{Issuer}/.well-known/openid-configuration&quot;</span>, <span class="word">new</span> OpenIdConnectConfigurationRetriever());
var name = <span class="word">new</span> Regex(@<span class="text">&quot;^[a-z][a-z0-9_-]*(\\.[a-z][a-z0-9_-]*){0,7}$&quot;</span>);

<span class="word">async</span> Task&lt;JwtSecurityToken&gt; Verify(string token)
{
    var discovery = <span class="word">await</span> config.GetConfigurationAsync();
    <span class="word">new</span> JwtSecurityTokenHandler().ValidateToken(token, <span class="word">new</span> TokenValidationParameters
    {
        ValidIssuer = Issuer, ValidAudience = <span class="text">&quot;https://api.example.com/orders&quot;</span>,
        IssuerSigningKeys = discovery.SigningKeys, ValidAlgorithms = <span class="word">new</span>[] { <span class="text">&quot;ES256&quot;</span>, <span class="text">&quot;EdDSA&quot;</span> },
        ClockSkew = TimeSpan.FromSeconds(<span class="number">30</span>), RequireExpirationTime = <span class="word">true</span>,
    }, out var validated);
    <span class="word">return</span> (JwtSecurityToken)validated;
}

bool HasPermission(IEnumerable&lt;string&gt; grants, string required) =&gt;
    required.Length &lt;= <span class="number">128</span> &amp;&amp; name.IsMatch(required) &amp;&amp;
    grants.Any(g =&gt; g == <span class="text">&quot;*&quot;</span> || g == required || (g.EndsWith(<span class="text">&quot;.*&quot;</span>) &amp;&amp; required.StartsWith(g[..^<span class="number">1</span>])));

var jwt = <span class="word">await</span> Verify(bearerToken);
var permissions = jwt.Claims.Where(c =&gt; c.Type == <span class="text">&quot;permissions&quot;</span>).Select(c =&gt; c.Value);
<span class="word">if</span> (!HasPermission(permissions, <span class="text">&quot;orders.read&quot;</span>)) { /* answer <span class="number">403</span> insufficient_permission */ }</code></pre><button type="button">Copy</button></div><h2 id="go">Go</h2><p>Using the keyfunc (v3) and golang-jwt (v5) modules.</p><div class="code"><pre tabindex="0"><code>package tokens

<span class="word">import</span> (
	<span class="text">&quot;regexp&quot;</span>
	<span class="text">&quot;strings&quot;</span>

	<span class="text">&quot;github.com/MicahParks/keyfunc/v3&quot;</span>
	<span class="text">&quot;github.com/golang-jwt/jwt/v5&quot;</span>
)

<span class="word">const</span> issuer = <span class="text">&quot;https://sso-api.geeth.world&quot;</span>

var name = regexp.MustCompile(<span class="text">\`^[a-z][a-z0-9_-]*(\\.[a-z][a-z0-9_-]*){0,7}$\`</span>)

func Verify(token string, jwks keyfunc.Keyfunc) (jwt.MapClaims, error) { <span class="note">// jwks, _ := keyfunc.NewDefault([]string{issuer + &quot;/.well-known/jwks.json&quot;})</span>
	claims := jwt.MapClaims{}
	_, err := jwt.ParseWithClaims(token, claims, jwks.Keyfunc,
		jwt.WithValidMethods([]string{<span class="text">&quot;ES256&quot;</span>, <span class="text">&quot;EdDSA&quot;</span>}),
		jwt.WithIssuer(issuer), jwt.WithAudience(<span class="text">&quot;https://api.example.com/orders&quot;</span>),
		jwt.WithLeeway(<span class="number">30_000_000_000</span>), jwt.WithExpirationRequired()) <span class="note">// 30 s</span>
	<span class="word">return</span> claims, err
}

func HasPermission(grants []string, required string) bool {
	<span class="word">if</span> len(required) &gt; <span class="number">128</span> || !name.MatchString(required) {
		<span class="word">return</span> <span class="word">false</span>
	}
	<span class="word">for</span> _, g := range grants {
		<span class="word">if</span> g == <span class="text">&quot;*&quot;</span> || g == required || (strings.HasSuffix(g, <span class="text">&quot;.*&quot;</span>) &amp;&amp; strings.HasPrefix(required, g[:len(g)-<span class="number">1</span>])) {
			<span class="word">return</span> <span class="word">true</span>
		}
	}
	<span class="word">return</span> <span class="word">false</span>
}</code></pre><button type="button">Copy</button></div><p>Check your code against the <a href="guides/token-reference#test-vectors">test vectors</a>. Back to the <a href="guides/developers">developer hub</a>.</p>`,headings:[{id:`python`,text:`Python`,level:2},{id:`java`,text:`Java`,level:2},{id:`c`,text:`C#`,level:2},{id:`go`,text:`Go`,level:2}],summary:`Short examples for checking a geeth.world access token and a permission in Python, Java, C# and Go. These are examples, not an official SDK: they are…`};export{s as default};