# HAZE BYPASS storefront

Static single-page storefront. No build step, no framework, no backend. Five files plus optional screenshots.

```
site/
  index.html
  config.js          <- everything you edit lives here
  css/style.css
  js/snow.js         <- canvas snow, holiday layer only
  js/main.js
  assets/            <- brand art: mark.webp, logo.png, hero.jpg
  media/             <- drop menu.png, ingame.png, setup.png here
```

## Brand art

Three files in `assets/`, pointed at by the `brand` block in [config.js](config.js).

| File | Where it lands |
|---|---|
| `mark.webp` | the H in the nav, and the browser tab icon |
| `logo.png` | the framed lockup in the hero |
| `hero.jpg` | the smoke plate behind the hero, held to the right at 17% opacity |

Both logo files ship on a solid near-black plate rather than transparency. The nav mark is screen-blended so the plate drops out at that size; the hero lockup is given a bordered frame instead, because at hero size the plate edge shows through blending. If you ever export the lockup with real alpha, delete `.lockup-frame`'s border and background in [css/style.css](css/style.css) and it will sit bare on the page.

An empty path in `brand` falls back to text, never to a broken image: the nav renders the name in type and the hero renders its H1.

## Run it locally

```powershell
Start-Process "C:\Users\famel\Desktop\OJBS-CLAUDE (3)\site\index.html"
```

## Links

`discord` in [config.js](config.js) is wired to `https://discord.gg/P4eb8uHq6C` and every call to action opens it — nav button, hero button, all three plan buttons, the closing band and the footer link. Blank it and they all render disabled with `discord link unset` rather than pointing nowhere. `support` overrides it when set; empty falls back to `discord`.

## What else is unset

Nothing below breaks the page. Each renders a visible gate instead of a guess.

| Key | While it is empty |
|---|---|
| `target` | status strip reads `target: unset in config.js` |
| `targetBuild` | strip reads `build unset` |
| `status` | strip reads `status: unset in config.js`, grey dot |
| `statusUpdated` | strip reads `updated: unset` |
| `holiday.promo.headline` | the promo band under the nav is hidden entirely |
| `plans[].priceBefore` | no struck-through old price is shown |
| `gallery[].src` | tile renders as a striped placeholder naming the missing file |

`status` takes exactly one of `undetected`, `updating`, `down`, or `""`. Anything else is treated as unset.

## Holiday layer

Everything festive is controlled by the `holiday` block in [config.js](config.js).

- `enabled: false` — strips the winter palette, the snow, the countdown and the promo band in one edit. The page returns to the dark violet base theme.
- `snow: false` — keeps the palette, kills the canvas.
- `snowDensity` — flakes on a 1920-wide viewport, scaled down on narrower screens, clamped to 18–240.
- `countdownTo` — ISO 8601, local time. Hides itself once the date passes rather than counting negative.
- `promo.headline` / `promo.note` / `promo.code` — write your own offer. Empty headline hides the band. The visitor can dismiss it; it comes back on reload.

Snow is skipped entirely for a visitor with `prefers-reduced-motion: reduce`, and the canvas drops its frame budget rather than jumping when the tab was backgrounded.

A discount is two edits, not one: write the promo text **and** set `priceBefore` on the plans that actually dropped. Nothing calculates a sale price for you.

## Hosting

Any static host. Cloudflare Pages, GitHub Pages, Netlify, or a plain nginx root. Upload the `site/` folder as-is.

`index.html` carries `<meta name="robots" content="noindex, nofollow">`. Delete that line if you want the page indexed.

The only external request is the Inter font from `fonts.googleapis.com`. Drop both `preconnect` lines and the font stylesheet link if you want zero third-party requests; the CSS falls back to Segoe UI.

## Payment

Nothing here processes payment. The posted flow is DM-based, so every button opens Discord and that is all it does.
