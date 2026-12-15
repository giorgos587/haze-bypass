# Putting the shield in front — the whole list, in order

Everything here needs your own accounts, so it is yours to click. The
server side is already built and waiting: the origin lock is in the code
and switched off until the secret is set.

The secret is generated and sitting in **`C:\Users\famel\Desktop\origin-secret.txt`**.
Open that file when a step below says "the secret". Do not paste it into a
chat, a commit or a screenshot — anyone holding it can walk past the
shield.

---

## 0. A domain

The shield only works on a domain you own. `haze-bypass-production.up.railway.app`
belongs to Railway and cannot be proxied.

Buy one anywhere (Namecheap, Porkbun, Cloudflare Registrar). A `.com` is
about €10 a year, a `.xyz` about €2. Anything is fine — the name only has
to be yours.

---

## 1. Cloudflare

1. Make an account at **dash.cloudflare.com**.
2. **Add a site** → type the domain → **Free** plan.
3. Cloudflare shows **two nameservers**. Leave the tab open.

## 2. The registrar

1. Where you bought the domain → **Nameservers** → Custom.
2. Replace both with Cloudflare's two → Save.
3. Minutes to hours later Cloudflare emails that the zone is **Active**.

## 3. Railway takes the domain

1. Railway → the service → **Settings → Networking → Custom Domain**.
2. Type `haze.yourdomain.com` (or the bare domain).
3. Railway answers with a **CNAME target** ending in `.up.railway.app`.
   Copy it.

## 4. Cloudflare points at Railway

1. Cloudflare → **DNS → Records → Add record**.
2. Type **CNAME**, Name `haze` (or `@` for the bare domain), Target the
   one Railway gave.
3. **Proxy status: Proxied** — the cloud must be **orange**. Grey means
   the traffic skips Cloudflare entirely and none of this helps.
4. Save. **SSL/TLS → Overview → Full (strict)**.
5. Wait for Railway to mark the domain verified, then open it in a
   browser. The site should load on your own name.

## 5. Discord follows the domain

1. Railway → Variables → `DISCORD_REDIRECT_URI` =
   `https://haze.yourdomain.com/auth/discord/callback` → Save.
2. Discord portal → your application → **OAuth2 → Redirects** → the same
   line, character for character → **Save Changes**.
3. Railway → **Redeploy**. Sign in once to check it comes back clean.

## 6. Turn the shield on

Cloudflare → **Security → Bots → Bot Fight Mode: On**.

Cloudflare → **Security → WAF → Rate limiting rules → Create rule**:

| Field | Value |
|-------|-------|
| Name | auth |
| If | URI Path starts with `/auth/` |
| Rate | 20 requests per 1 minute |
| Counting | by IP |
| Then | Block, 10 minutes |

A second one, same shape, for the rest of the API:

| Field | Value |
|-------|-------|
| Name | api |
| If | URI Path starts with `/api/` |
| Rate | 300 requests per 1 minute |
| Counting | by IP |
| Then | Block, 1 minute |

Cloudflare → **Caching → Cache Rules → Create rule**:

| Field | Value |
|-------|-------|
| Name | static |
| If | URI Path starts with `/css/` **or** `/js/` **or** `/media/` **or** `/assets/` |
| Then | Eligible for cache, Edge TTL 1 day |

Leave `/api/` and `/auth/` out of that rule. They must never be cached.

## 7. Lock the back door — last, not first

Only once the domain works through Cloudflare:

1. Cloudflare → **Rules → Transform Rules → Modify Request Header →
   Create rule**.
   - Name: `origin lock`
   - If: *All incoming requests*
   - Then: **Set static** → Header name `x-haze-origin` → Value: **the
     secret** from the file on your Desktop.
   - Deploy.
2. Railway → Variables → `ORIGIN_SECRET` = **the same secret** → Save →
   **Redeploy**.

Now `haze-bypass-production.up.railway.app` answers `403 not this way` to
everyone, `/healthz` aside, and the only road in is through Cloudflare.

Check it:

- `https://haze.yourdomain.com` → the site loads.
- `https://haze-bypass-production.up.railway.app` → `not this way`.

If you ever lose the Cloudflare side, delete `ORIGIN_SECRET` in Railway
and redeploy; the site answers directly again.

## 8. While an attack is actually happening

- Cloudflare → **Security → Settings → Under Attack mode: On**. Every
  visitor gets a challenge; real buyers lose a second, scripts lose
  everything. Off again afterwards.
- Railway → Variables → `SIEGE=1` → Redeploy. Every budget on the server
  shrinks fourfold. Off again afterwards.

---

## What this reaches, honestly

| Layer | Stops |
|-------|-------|
| Cloudflare proxy | the volumetric flood, before your host sees it |
| `ORIGIN_SECRET` | the way around Cloudflare |
| the doorman in this repo | whatever still gets through, from tipping the process |

No layer, and no amount of money, makes it 100%. What these three do is
make the shop stay up through anything a shield that size absorbs, and
degrade politely — sign-ins and orders first — when it does not.
