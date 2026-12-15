# HAZE BYPASS server

Serves the site, verifies buyers through Discord, opens a delivery chat per
order, and feeds the admin panel. Plain Node, no packages to install.

Node 18 or newer is required, for the built-in `fetch`.

## 1. Make the Discord application

1. <https://discord.com/developers/applications> → **New Application**.
2. **OAuth2** → copy the **Client ID**, then **Reset Secret** and copy the
   **Client Secret**.
3. **OAuth2 → Redirects** → add exactly:
   `http://localhost:8700/auth/discord/callback`
   When the site goes on a real domain, add that one too and set
   `DISCORD_REDIRECT_URI` to match it.

## 2. Get your own Discord user id

Discord → Settings → Advanced → **Developer Mode** on. Right click your own
name → **Copy User ID**. That id is what makes an account an admin here.

## 3. Run it

PowerShell, from the project folder:

```powershell
$env:DISCORD_CLIENT_ID = "your client id"
```

```powershell
$env:DISCORD_CLIENT_SECRET = "your client secret"
```

```powershell
$env:ADMIN_DISCORD_IDS = "your discord user id"
```

```powershell
node server/server.js
```

Then open <http://localhost:8700>.

To avoid retyping them, put the three lines in `server/.env.cmd` and run
`. .\server\.env.cmd` before starting. Keep that file out of any upload —
the client secret is the one value here that matters.

## What runs without the Discord values

The server still starts and serves the site. Sign-in answers 503 with a
line saying what is missing, Buy stays gated, and the panel cannot be
reached because nobody can be an admin. Everything else works.

## Where the data is

`server/data/store.json` — orders and their messages.
`server/data/secret.txt` — the key that signs session cookies. Delete it to
sign everyone out at once.

Back up `store.json`. It is the whole record of orders and takings, and
nothing else holds a copy.

## The endpoints

| Method | Path | Who |
|---|---|---|
| GET | `/api/me` | anyone |
| GET | `/auth/discord` | anyone |
| POST | `/api/logout` | anyone |
| POST | `/api/orders` | verified |
| GET | `/api/orders/mine` | verified |
| GET | `/api/orders/:id` | the buyer or an admin |
| PATCH | `/api/orders/:id` | admin |
| POST | `/api/orders/:id/messages` | the buyer or an admin |
| GET | `/api/orders/:id/stream` | the buyer or an admin |
| GET | `/api/admin/orders` | admin |

Prices come from `server/config.js`, never from the browser, so a buyer
cannot send their own number.

## Putting it on Railway

Railway runs `npm start`, which is `node server/server.js`. Nothing is
installed, so the build is fast and there is no lockfile to keep.

**1. Push the project to GitHub.** `.gitignore` already keeps
`server/data/` and `server/.env.cmd` out. Check that neither appears in
`git status` before the first push — the client secret and the cookie key
live there.

**2. Railway → New Project → Deploy from GitHub repo**, pick it. It
detects Node and starts.

**3. Add a volume**, or you lose every order on the next deploy. Service →
**Variables → + Volume**, mount path `/data`. Railway's filesystem is
rebuilt on each deploy; only the volume survives.

**4. Variables** (Service → Variables):

| Name | Value |
|---|---|
| `DATA_DIR` | `/data` |
| `DISCORD_CLIENT_ID` | from the Discord portal |
| `DISCORD_CLIENT_SECRET` | from the Discord portal |
| `DISCORD_REDIRECT_URI` | `https://YOUR-DOMAIN/auth/discord/callback` |
| `ADMIN_DISCORD_IDS` | your Discord user id |
| `SESSION_SECRET` | a long random string you make up once |

Do not set `PORT`. Railway sets it, and the server reads it.

**5. Get the domain.** Service → Settings → Networking → **Generate
Domain**. Copy it, put it in `DISCORD_REDIRECT_URI` above, and add that
same full URL to the Discord portal under OAuth2 → Redirects. The two must
match character for character or Discord refuses the sign-in.

**6. Redeploy** after setting the variables, then open the domain and
press Login.

Railway terminates TLS and forwards `X-Forwarded-Proto: https`, which is
what makes the session cookie set `Secure` there and not on localhost.

Keep the localhost redirect in the Discord portal as well — a portal
application can hold several, so your machine and the live site both work.

### Backing it up

The volume is the only copy. From the panel, Export writes the month you
are looking at as JSON; do it on a schedule you will actually keep.

## Before it faces the internet

- Put it behind HTTPS. The session cookie only sets `Secure` when the
  request arrives with `X-Forwarded-Proto: https`.
- Set `SESSION_SECRET` yourself rather than leaving the generated file.
- `store.json` is read into memory at startup; it is sized for a shop, not
  for a hundred thousand orders.

### Floods

The server carries a doorman (`server/lib/guard.js`): a per-address budget
refilled every minute, a short lock-out once one is spent, a cap on open
chat streams, and hard timeouts so a socket cannot be opened and then left
to dribble. The budgets live in `guard.rules` in `config.js`:

| Budget   | Per minute | Covers                                    |
|----------|-----------:|-------------------------------------------|
| default  |        240 | pages, styles, pictures                    |
| read     |        120 | `GET /api/...`                             |
| write    |         40 | orders, messages, status moves             |
| auth     |         12 | `/auth/...`, where each try costs Discord  |
| play     |        120 | a spin, a tile, a take-off, a redeem       |
| upload   |          8 | pictures in the chat                       |

`/healthz` is never limited, so the host can always see the deploy.

**Set `TRUST_PROXY=1` when the server sits behind a proxy** — Railway does,
and it is switched on there automatically. Behind a proxy with it off,
every visitor shares the proxy's address and one of them can lock out the
rest; reachable directly with it on, a caller can pick their own bucket
with a header. `GUARD=off` turns the whole thing off.

Four lines, cheapest first:

1. **The socket.** One address may hold 24 open at once, one /24 (or /64)
   may hold 120. Past that the connection is destroyed before a byte is
   read. An address already blocked never gets further than this.
2. **Escalation.** A first overrun costs a minute, then five, then
   thirty, then an hour. An address that behaves for an hour starts
   again from the first rung.
3. **The budgets**, per address and per neighbourhood — a /24 may spend
   `subnetFactor` (6) times one address's allowance, so a rack of
   machines side by side cannot multiply the limit by fifty.
4. **Load shedding.** The event loop's own delay is measured; past
   `shedAboveLagMs` (250 ms) the cheap traffic gets `503 busy` with
   `Retry-After: 2`, while signing in, `/api/me` and anything on
   `/api/orders` keep their place.

The site itself is read once into memory, gzipped once, and served from
there with an ETag (`server/lib/statics.js`): a flood of page requests
costs a map lookup and a write, and a browser that already has the file
is answered `304` with no body. The cache checks the file's timestamp, so
editing a file on a running server still shows up.

Measured on one laptop core, through the doorman, with `TRUST_PROXY=1`:

| Flood                               | Result                          |
|-------------------------------------|---------------------------------|
| 100 hits from one address            | all 200                         |
| 200 more from the same address       | 20 through, 180 × `429`         |
| a different address, 20 hits         | all 200 — untouched by the above |
| 1200 hits from 60 hosts in one /24   | 734 through, 466 refused        |
| 1200 hits from 1200 scattered hosts  | all 200, ~2200/s                |
| 50 hits with the file already cached | 50 × `304`, ~2900/s             |
| 40 sockets from one address          | 24 kept, 16 destroyed at the door |

That last row but one is the honest one: **a thousand different addresses
are not stopped by any of this.** Thousands of hosts aimed at
the domain are absorbed in front of the process or not at all: put
Cloudflare, or the host's own shield, in front and proxy the domain
through it. What is written here is the second line — it keeps one
script, one rack, or one bored visitor from spoiling the day, and it
keeps the paid work landing while the cheap traffic is turned away.

### Cloudflare in front

The shield only works on a domain you own: `*.up.railway.app` belongs to
Railway and cannot be proxied. Everything below assumes a domain.

1. **Add the domain to Cloudflare.** dash.cloudflare.com → Add a site →
   the domain → Free plan. Cloudflare reads the records it finds and
   gives you two nameservers.
2. **Point the registrar at them.** Where the domain was bought →
   nameservers → replace both with Cloudflare's. It takes minutes to
   hours; Cloudflare emails when the zone is active.
3. **Tell Railway the domain.** Service → Settings → Networking →
   Custom Domain → `haze.example.com` (or the root). Railway answers
   with a CNAME target that ends in `.up.railway.app`.
4. **Put that target in Cloudflare DNS.** DNS → Records → Add record →
   CNAME, name `haze` (or `@` for the root — Cloudflare flattens it),
   target the one Railway gave, **Proxy status: Proxied**, the orange
   cloud. Grey cloud means the traffic skips Cloudflare entirely.
5. **SSL/TLS → Overview → Full (strict).** Railway serves a real
   certificate, so anything weaker only loosens the link.
6. **Wait for Railway to say the domain is verified**, then open it.

#### What to switch on there

- **Security → Bots → Bot Fight Mode.** Free, and it removes most of
  the dumb traffic before it reaches this server.
- **Security → WAF → Rate limiting rules.** One rule is enough to start:
  path `/auth/*`, 20 requests per minute per IP, block for 10 minutes.
  Add a second for `/api/*` at 300 a minute if the shop gets busy.
- **Caching → Cache Rules.** The site is static: a rule matching
  `/css/*`, `/js/*`, `/media/*`, `/assets/*` with Eligible for cache and
  an edge TTL of a day means those requests never reach Railway at all.
  Leave `/api/*` and `/auth/*` out of it — they must not be cached.
- **Security → Settings → Under Attack mode**, the switch to flip while
  something is actually happening. It challenges every visitor, so it
  costs real buyers a second; turn it off when the storm passes.

#### After the domain changes

- Railway variable `DISCORD_REDIRECT_URI` → `https://<the new domain>/auth/discord/callback`.
- Discord portal → OAuth2 → Redirects → add the same line → Save.
- `TRUST_PROXY` is already on under Railway. Behind Cloudflare the first
  hop of `X-Forwarded-For` is the real visitor, which is what the
  doorman counts, so its budgets keep working per person rather than
  per proxy.

#### The hole to close afterwards

The Railway domain keeps working, and anything that finds it walks past
Cloudflare. Two ways to shut it:

- Railway → Settings → Networking → remove the generated domain once the
  custom one answers, or
- **make the server refuse anything that did not come through
  Cloudflare.** This is built in:

  1. Pick a long random string.
  2. Railway → Variables → `ORIGIN_SECRET` = that string → Save.
  3. Cloudflare → Rules → Transform Rules → **Modify Request Header** →
     Create rule → applies to all incoming requests → Set static →
     header `x-haze-origin`, value the same string → Deploy.
  4. Redeploy on Railway.

  From then on the Railway address answers `403 not this way` to
  everything but `/healthz`, and the only road in is through the
  shield. Set it before Cloudflare is actually in front and you lock
  yourself out, which is why it is empty by default.

### While something is happening

- Railway → Variables → `SIEGE=1` → Redeploy. Every budget shrinks
  fourfold: the page allowance drops from 120 in a burst to 30, writes
  from 20 to 5, sign-in from 6 to 1. Take it off when the storm passes.
- Cloudflare → Security → Settings → **Under Attack mode**.

### Hygiene, always on

| Checked | Limit | Answer |
|---------|-------|--------|
| method | GET, HEAD, POST, PATCH, OPTIONS | `405` |
| URL length | 2048 | `414` |
| header block | 16 KB (`maxHeaderSize`) | `400` by node |
| JSON body | 4 KB, messages 2.5 KB | `413` |
| picture | 6 MB, and typed by its own first bytes | `413` / `415` |

### What 100% would take

There is no 100%. A flood big enough fills the pipe into the host and
nothing written in this repository is on that pipe. What is reachable:

1. Cloudflare in front, domain proxied — stops the volumetric part.
2. `ORIGIN_SECRET` set — stops the way round it.
3. The doorman here — stops what gets through anyway from tipping the
   process over, and keeps sign-ins and orders landing while the cheap
   traffic is turned away.

With all three on, the shop stays up through anything a shield that
size absorbs, and degrades politely rather than dying when it does not.
