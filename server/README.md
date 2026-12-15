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

What this does **not** do is stop a real flood. Thousands of hosts aimed at
the domain are absorbed in front of the process or not at all: put
Cloudflare, or the host's own shield, in front and proxy the domain
through it. This stays the second line, the one that keeps a single
script from spoiling the day.
