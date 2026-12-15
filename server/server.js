/* HAZE BYPASS — site, Discord sign-in, orders, delivery chat, stats.

   node server/server.js

   No dependencies. Node 18 or newer, for the built-in fetch. */

"use strict";

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const cfg = require("./config");
const H = require("./lib/http");
const { Store } = require("./lib/store");
const { Wallet } = require("./lib/wallet");
const mines = require("./lib/mines");
const slots = require("./lib/slots");
const crash = require("./lib/crash");
const chicken = require("./lib/chicken");
const ice = require("./lib/ice");
const flip = require("./lib/flip");
const tower = require("./lib/tower");
const blackjack = require("./lib/blackjack");
const { Guard } = require("./lib/guard");
const { Statics } = require("./lib/statics");
const { Sessions, resolveSecret } = require("./lib/sessions");
const discord = require("./lib/discord");

const store = new Store(cfg.dataDir);
const wallet = new Wallet(cfg.dataDir);

/* The doorman stands in front of every route; which budget a request
   draws on is decided in one place, below. */
const guard = new Guard({
  rules: cfg.guard.rules,
  trustProxy: cfg.guard.trustProxy,
  maxStreams: cfg.guard.maxStreams,
  escalate: cfg.guard.escalate,
  siege: cfg.guard.siege,
  siegeFactor: cfg.guard.siegeFactor,
  maxSocketsPerAddress: cfg.guard.maxSocketsPerAddress,
  maxSocketsPerSubnet: cfg.guard.maxSocketsPerSubnet,
  subnetFactor: cfg.guard.subnetFactor,
  shedAboveLagMs: cfg.guard.shedAboveLagMs
});

/* The site, held in memory and gzipped once. Under load this is the
   difference between a disk read per request and a map lookup. */
const statics = new Statics(cfg.siteDir);

/* What survives a squeeze. Signing in, opening a delivery and writing in
   one are the work the shop exists for; a page reload is not, and goes
   first when the loop is behind. */
function priorityOf(path, method) {
  if (path.indexOf("/auth/") === 0) { return "high"; }
  if (path.indexOf("/api/orders") === 0) { return "high"; }
  if (path === "/api/me" || path === "/api/logout") { return "high"; }
  return "normal";
}

/* Which budget a path draws on. Unknown paths pay from the wide one. */
function budgetFor(path, method) {
  if (path.indexOf("/auth/") === 0) { return "auth"; }
  if (path.indexOf("/pictures") !== -1 && method === "POST") { return "upload"; }
  if (path.indexOf("/api/games/") === 0) { return "play"; }
  if (path.indexOf("/api/redeem") === 0 && method === "POST") { return "play"; }
  if (path.indexOf("/api/") === 0) { return method === "GET" ? "read" : "write"; }
  return "default";
}
const sessions = new Sessions(resolveSecret(cfg.sessionSecret, cfg.dataDir), cfg.sessionDays);

// Open chat streams, by order id.
const streams = new Map();

/* ---------- identity ---------- */

function currentUser(req) {
  const cookies = H.parseCookies(req);
  return sessions.read(cookies.haze_session);
}

function isAdmin(user) {
  return !!user && cfg.adminIds.indexOf(String(user.id)) !== -1;
}

function publicUser(user) {
  if (!user) { return null; }
  return {
    id: user.id,
    username: user.username,
    avatar: user.avatar || "",
    isAdmin: isAdmin(user)
  };
}

/* ---------- chat streams ---------- */

function addStream(orderId, res) {
  if (!streams.has(orderId)) { streams.set(orderId, new Set()); }
  streams.get(orderId).add(res);
}

function dropStream(orderId, res) {
  const set = streams.get(orderId);
  if (!set) { return; }
  set.delete(res);
  if (set.size === 0) { streams.delete(orderId); }
}

function pushMessage(orderId, message) {
  const set = streams.get(orderId);
  if (!set) { return; }
  const line = "event: message\ndata: " + JSON.stringify(message) + "\n\n";
  set.forEach((res) => {
    try { res.write(line); } catch (e) { dropStream(orderId, res); }
  });
}

function pushStatus(orderId, order) {
  const set = streams.get(orderId);
  if (!set) { return; }
  const line = "event: status\ndata: " + JSON.stringify({
    status: order.status, price: order.price, method: order.method,
    slot: order.slot, note: order.note
  }) + "\n\n";
  set.forEach((res) => {
    try { res.write(line); } catch (e) { dropStream(orderId, res); }
  });
}

/* ---------- stats ---------- */

function monthKeyOf(iso) {
  if (!iso) { return ""; }
  const d = new Date(iso);
  if (isNaN(d.getTime())) { return ""; }
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
}

function statsFor(orders) {
  const out = {
    total: orders.length,
    byStatus: {},
    revenue: 0,
    earners: 0,
    byPlan: {},
    byMethod: {},
    byWeekday: [0, 0, 0, 0, 0, 0, 0],
    byHour: {}
  };

  cfg.statuses.forEach((s) => { out.byStatus[s] = 0; });

  orders.forEach((o) => {
    const status = cfg.statuses.indexOf(o.status) === -1 ? "open" : o.status;
    out.byStatus[status] += 1;

    const price = Number(o.price);
    if (cfg.earning.indexOf(status) !== -1 && isFinite(price)) {
      out.revenue += price;
      out.earners += 1;
      const plan = o.plan || "unspecified";
      out.byPlan[plan] = (out.byPlan[plan] || 0) + price;
      const method = o.method || "unspecified";
      out.byMethod[method] = (out.byMethod[method] || 0) + price;
    }

    const when = o.slot && o.slot.date ? o.slot.date : null;
    if (when) {
      const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(when);
      if (parts) {
        const day = new Date(Date.UTC(+parts[1], +parts[2] - 1, +parts[3])).getUTCDay();
        out.byWeekday[day] += 1;
      }
    }
    if (o.slot && o.slot.time) {
      const hour = String(o.slot.time).slice(0, 2) + ":00";
      out.byHour[hour] = (out.byHour[hour] || 0) + 1;
    }
  });

  out.average = out.earners ? out.revenue / out.earners : 0;
  return out;
}

/* ---------- routes ---------- */

function routeAuthStart(req, res) {
  if (!discord.configured(cfg)) {
    return H.send(res, 503,
      "Discord sign-in is not configured on this server. " +
      "Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, then restart.",
      { "Content-Type": "text/plain; charset=utf-8" });
  }

  H.send(res, 302, "", { Location: discord.authorizeUrl(cfg, makeState()) });
}

/* The state is signed, not remembered.

   Holding it in memory meant a restart between the redirect to Discord and
   the trip back threw the sign-in away, and two replicas never agreed on
   what was pending. A signature over a random value and the minute it was
   made survives both, and still cannot be forged. */
function makeState() {
  const body = discord.newState() + "." + Date.now();
  return body + "." + sessions.sign(body);
}

function stateIsOurs(state) {
  if (typeof state !== "string") { return false; }

  const parts = state.split(".");
  if (parts.length !== 3) { return false; }

  const made = Number(parts[1]);
  if (!made || Date.now() - made > 600000) { return false; }

  const want = sessions.sign(parts[0] + "." + parts[1]);
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function routeAuthCallback(req, res, url) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (!code || !stateIsOurs(state)) {
    return H.send(res, 400, "Sign-in did not come back cleanly. Try again from the site.",
      { "Content-Type": "text/plain; charset=utf-8" });
  }

  try {
    const token = await discord.exchangeCode(cfg, code);
    const user = await discord.fetchUser(token);
    const secure = (req.headers["x-forwarded-proto"] || "").indexOf("https") === 0;

    H.send(res, 302, "", {
      Location: "/",
      "Set-Cookie": sessions.cookie(sessions.create(user), secure)
    });
  } catch (e) {
    console.error("[auth] " + e.message);
    H.send(res, 502, "Discord refused the sign-in: " + e.message,
      { "Content-Type": "text/plain; charset=utf-8" });
  }
}

/* The last few orders that were actually paid or delivered, for the notice
   in the corner of the page. Plan and age only: no id, no name, no avatar,
   nothing that points at a buyer. An empty list means an empty corner —
   the page never invents one. */
function routeRecent(req, res) {
  const out = store.allOrders()
    .filter((o) => cfg.earning.indexOf(o.status) !== -1)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 8)
    .map((o) => ({ plan: o.plan, at: o.createdAt }));

  H.json(res, 200, { recent: out });
}

function routeMe(req, res) {
  const user = currentUser(req);

  /* A wallet is opened the first time its owner is seen, and the welcome
     coins are paid once: the ledger is what says whether they already
     were, so a second sign-in adds nothing. */
  let coins = null;
  if (user) {
    const acc = wallet.account(user);
    if (cfg.coins.welcome > 0 && acc.ledger.length === 0) {
      wallet.credit(user, cfg.coins.welcome, "welcome");
    }
    coins = wallet.balance(user);
  }

  H.json(res, 200, {
    user: publicUser(user),
    discordReady: discord.configured(cfg),
    plans: cfg.plans,
    coins: coins,
    coinName: cfg.coins.name,
    coinShort: cfg.coins.short
  });
}

function routeLogout(req, res) {
  H.send(res, 200, JSON.stringify({ ok: true }), {
    "Content-Type": "application/json; charset=utf-8",
    "Set-Cookie": sessions.clearCookie()
  });
}

function routeCreateOrder(req, res, user) {
  H.readJson(req, 4096, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const key = String(body.plan || "");
    const plan = cfg.plans[key];
    if (!plan) { return H.fail(res, 400, "unknown plan"); }

    if (store.openCountFor(user.id) >= cfg.maxOpenOrdersPerUser) {
      return H.fail(res, 429,
        "You already have " + cfg.maxOpenOrdersPerUser + " deliveries open. " +
        "Finish one before opening another.");
    }

    let slot = null;
    if (body.slot && typeof body.slot === "object") {
      const date = String(body.slot.date || "");
      const time = String(body.slot.time || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time)) {
        slot = { date: date, time: time, label: String(body.slot.label || "").slice(0, 80) };
      }
    }

    let method = "";
    if (typeof body.method === "string" && cfg.methods.indexOf(body.method) !== -1) {
      method = body.method;
    }

    /* A voucher is checked before the order exists and spent after it
       does, so a refused one never leaves a half-made delivery behind. */
    const code = String(body.voucher || "").trim().toUpperCase();
    let cut = null;

    if (code) {
      const held = wallet.voucher(user, code);
      if (!held) { return H.fail(res, 400, "no such voucher on your account"); }
      if (held.usedOn) { return H.fail(res, 409, "that voucher is already spent"); }
      if (held.plan !== key) {
        return H.fail(res, 409,
          "that voucher is for " + ((cfg.plans[held.plan] || {}).label || held.plan));
      }
      if (!voucherLive(held)) { return H.fail(res, 409, "that voucher has run out"); }
      cut = held;
    }

    const order = store.createOrder(user, plan, key, slot);
    if (method) { store.updateOrder(order.id, { method: method }, ["method"]); }

    if (cut) {
      wallet.useVoucher(user, cut.code, order.id);
      const price = Math.round(plan.price * (100 - cut.percent)) / 100;
      store.updateOrder(order.id, {
        price: price,
        discount: cut.percent,
        voucher: cut.code
      }, ["price", "discount", "voucher"]);
      order.price = price;
      order.discount = cut.percent;
      order.voucher = cut.code;
    }

    /* The opening message is written for them, from what they chose, so the
       thread starts with the order on the record instead of "hi". */
    let opening = openingLine(order, plan, slot, method);
    if (cut) {
      opening = opening.replace("\u20ac" + plan.price,
        "\u20ac" + order.price + " (" + cut.percent + "% off with " + cut.code + ")");
    }
    store.addMessage(order, user, opening, false);

    H.json(res, 201, { order: trimOrder(order, false) });
  });
}

function openingLine(order, plan, slot, method) {
  const lines = [
    "Order: " + plan.label + " — €" + plan.price
  ];
  if (slot && slot.date) {
    lines.push("Setup: " + slot.date + " " + slot.time + " (Athens time)");
  } else {
    lines.push("Setup: no time picked yet");
  }
  lines.push("Payment: " + (method || "not chosen yet"));
  return lines.join("\n");
}

function trimOrder(order, withMessages) {
  const out = {
    id: order.id,
    plan: order.plan,
    planKey: order.planKey,
    price: order.price,
    method: order.method,
    status: order.status,
    discount: order.discount || 0,
    voucher: order.voucher || "",
    slot: order.slot,
    note: order.note,
    createdAt: order.createdAt,
    lastMessageAt: order.lastMessageAt,
    unreadForStaff: order.unreadForStaff,
    unreadForBuyer: order.unreadForBuyer,
    user: order.user,
    messageCount: order.messages.length
  };
  if (withMessages) { out.messages = order.messages; }
  return out;
}

function canSee(order, user) {
  return order.userId === user.id || isAdmin(user);
}

/* ---------- pictures ----------

   A buyer sends the shot of the paysafecard slip or the transfer, which is
   the whole evidence of a payment, so it is written to the volume beside
   the store rather than kept in memory or pasted into the thread as text.

   The type is not taken from the request: the first bytes are read and the
   file is only written if they are a PNG, a JPEG or a WEBP. The name is
   generated here, so nothing a client sends ever becomes a path. */

const PICTURE_DIR = path.join(cfg.dataDir, "pictures");

function sniff(buf) {
  if (buf.length > 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { type: "image/png", ext: "png" };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { type: "image/jpeg", ext: "jpg" };
  }
  if (buf.length > 12 &&
      buf.slice(0, 4).toString("latin1") === "RIFF" &&
      buf.slice(8, 12).toString("latin1") === "WEBP") {
    return { type: "image/webp", ext: "webp" };
  }
  return null;
}

function routePostPicture(req, res, user, order) {
  if (store.recentMessageCount(user.id) >= cfg.maxMessagesPerMinute) {
    return H.fail(res, 429, "slow down a moment");
  }

  const chunks = [];
  let size = 0;
  let stopped = false;

  req.on("data", (chunk) => {
    if (stopped) { return; }
    size += chunk.length;
    if (size > cfg.maxPictureBytes) {
      stopped = true;
      req.destroy();
      return H.fail(res, 413, "picture too large, 6 MB is the limit");
    }
    chunks.push(chunk);
  });

  req.on("error", () => {
    if (!stopped) { stopped = true; H.fail(res, 400, "upload broke off"); }
  });

  req.on("end", () => {
    if (stopped) { return; }

    const body = Buffer.concat(chunks);
    if (body.length === 0) { return H.fail(res, 400, "empty upload"); }

    const kind = sniff(body);
    if (!kind || cfg.pictureTypes.indexOf(kind.type) === -1) {
      return H.fail(res, 415, "only png, jpeg and webp pictures");
    }

    const name = order.id + "-" + Date.now().toString(36) +
                 Math.random().toString(36).slice(2, 8) + "." + kind.ext;

    try {
      fs.mkdirSync(PICTURE_DIR, { recursive: true });
      fs.writeFileSync(path.join(PICTURE_DIR, name), body);
    } catch (e) {
      console.error("[pictures] " + e.message);
      return H.fail(res, 500, "could not store the picture");
    }

    const caption = String(req.headers["x-caption"] || "").slice(0, 200);
    const staff = isAdmin(user);
    const message = store.addMessage(order, user, caption, staff,
      { file: name, type: kind.type });

    pushMessage(order.id, message);
    H.json(res, 201, { message: message });
  });
}

/* The bytes come back only to the two people the order belongs to, and the
   browser is told not to guess at the type. */
function routeGetPicture(req, res, order, file) {
  const known = order.messages.some((m) => m.picture && m.picture.file === file);
  if (!known) { return H.fail(res, 404, "no such picture"); }

  const full = path.join(PICTURE_DIR, path.basename(file));
  fs.readFile(full, (err, data) => {
    if (err) { return H.fail(res, 404, "the picture is no longer stored"); }

    const type = file.slice(-4) === ".png" ? "image/png"
               : file.slice(-5) === ".webp" ? "image/webp"
               : "image/jpeg";

    H.send(res, 200, data, {
      "Content-Type": type,
      "Content-Length": data.length,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox"
    });
  });
}

function routePostMessage(req, res, user, order) {
  H.readJson(req, cfg.maxMessageChars + 512, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const text = String(body.text || "").trim();
    if (!text) { return H.fail(res, 400, "empty message"); }
    if (text.length > cfg.maxMessageChars) {
      return H.fail(res, 413, "message too long");
    }
    if (store.recentMessageCount(user.id) >= cfg.maxMessagesPerMinute) {
      return H.fail(res, 429, "slow down a moment");
    }

    const staff = isAdmin(user);
    const message = store.addMessage(order, user, text, staff);
    pushMessage(order.id, message);
    H.json(res, 201, { message: message });
  });
}

function routeStream(req, res, user, order) {
  /* A stream is held open for as long as the tab lives, so it is counted
     per address rather than rate limited: a few per visitor, and no way
     to pin a thousand sockets open from one machine. */
  if (cfg.guard.enabled && !guard.openStream(req)) {
    return H.fail(res, 429, "too many open chats from here");
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.write("retry: 3000\n\n");

  store.markRead(order, isAdmin(user));
  addStream(order.id, res);

  const ping = setInterval(() => {
    try { res.write(": ping\n\n"); } catch (e) { /* closed below */ }
  }, 25000);

  req.on("close", () => {
    clearInterval(ping);
    dropStream(order.id, res);
    if (cfg.guard.enabled) { guard.closeStream(req); }
  });
}

function routePatchOrder(req, res, order) {
  H.readJson(req, 4096, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const patch = {};
    if (typeof body.status === "string") {
      if (cfg.statuses.indexOf(body.status) === -1) {
        return H.fail(res, 400, "unknown status");
      }
      patch.status = body.status;
    }
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!isFinite(price) || price < 0) { return H.fail(res, 400, "bad price"); }
      patch.price = price;
    }
    if (typeof body.method === "string") { patch.method = body.method.slice(0, 40); }
    if (typeof body.note === "string") { patch.note = body.note.slice(0, 2000); }

    const wasDelivered = order.status === "delivered";
    const updated = store.updateOrder(order.id, patch,
      ["status", "price", "method", "note"]);

    /* Coins for a delivered order, paid the first time it gets there and
       never again, however often the status is moved afterwards. */
    if (!wasDelivered && updated.status === "delivered" && cfg.coins.perEuro > 0) {
      const reward = Math.floor(Number(updated.price) * cfg.coins.perEuro);
      if (reward > 0 && !updated.coinsPaid) {
        wallet.credit({ id: updated.userId, username: updated.user ? updated.user.username : "" },
          reward, "order " + updated.id);
        store.updateOrder(updated.id, { coinsPaid: true }, ["coinsPaid"]);
      }
    }

    pushStatus(order.id, updated);
    H.json(res, 200, { order: trimOrder(updated, false) });
  });
}

/* The buyer's own way out. A delivery that has not been paid for is theirs
   to drop; once it is paid or delivered only the seller moves it, so money
   that changed hands cannot be undone from the chat. The seller sees the
   reason as a line in the thread rather than as a thread that went quiet. */
function routeCancelOrder(req, res, user, order) {
  if (order.status === "cancelled") {
    return H.fail(res, 409, "this delivery is already closed");
  }
  if (order.status !== "open") {
    return H.fail(res, 409,
      "this delivery is already " + order.status + " — ask the seller to close it");
  }

  const updated = store.updateOrder(order.id, { status: "cancelled" }, ["status"]);

  const message = store.addMessage(order, user, "Closed by the buyer.", false, null);
  pushMessage(order.id, message);
  pushStatus(order.id, updated);

  H.json(res, 200, { order: trimOrder(updated, false) });
}

/* ---------- Haze Coins and the mines board ----------

   Every rule lives here, on the server. The browser sends a bet, a mine
   count and a tile index, and is told what happened; it is never told
   where the mines are while a round is in play, so a player reading their
   own page learns nothing the game did not mean to show them.

   The board is committed before the first pick: the round carries
   sha256(serverSeed) from the start, and the seed itself is handed over
   the moment the round ends, won or lost. */

function walletState(user) {
  return {
    coins: wallet.balance(user),
    name: cfg.coins.name,
    short: cfg.coins.short,
    history: wallet.history(user, 12)
  };
}

function routeWallet(req, res, user) {
  H.json(res, 200, walletState(user));
}

function boardRules() {
  return {
    tiles: cfg.mines.tiles,
    cols: cfg.mines.cols,
    minBet: cfg.mines.minBet,
    maxBet: cfg.mines.maxBet,
    minMines: cfg.mines.minMines,
    maxMines: cfg.mines.maxMines,
    defaultMines: cfg.mines.defaultMines
  };
}

function roundForClient(round, done, serverSeed, hit) {
  const tiles = round.tiles || cfg.mines.tiles;
  const out = {
    bet: round.bet,
    tiles: tiles,
    mineCount: round.mineCount,
    picks: round.picks,
    safePicks: round.picks.length,
    multiplier: mines.multiplier(tiles, round.mineCount, round.picks.length, cfg.mines.edge),
    next: round.picks.length + 1 <= tiles - round.mineCount
      ? mines.multiplier(tiles, round.mineCount, round.picks.length + 1, cfg.mines.edge)
      : null,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };
  if (done) {
    out.mines = round.mines;
    out.serverSeed = serverSeed;
    out.hit = hit === undefined ? null : hit;
  }
  return out;
}

function routeMinesState(req, res, user) {
  const round = wallet.round(user);
  if (!round) {
    return H.json(res, 200, { round: null, rules: boardRules(), wallet: walletState(user) });
  }
  H.json(res, 200, {
    round: roundForClient(round, false),
    rules: boardRules(),
    ladder: mines.ladder(round.tiles || cfg.mines.tiles, round.mineCount, cfg.mines.edge),
    wallet: walletState(user)
  });
}

function routeMinesStart(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (wallet.round(user)) { return H.fail(res, 409, "finish the round you have open"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.mines.minBet || bet > cfg.mines.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.mines.minBet + " to " + cfg.mines.maxBet + " coins");
    }

    const mineCount = Math.floor(Number(body.mines));
    if (!isFinite(mineCount) || mineCount < cfg.mines.minMines || mineCount > cfg.mines.maxMines) {
      return H.fail(res, 400,
        "pick between " + cfg.mines.minMines + " and " + cfg.mines.maxMines + " mines");
    }

    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || mines.newSeed().slice(0, 16);
    const serverSeed = mines.newSeed();
    const acc = wallet.account(user);
    const nonce = (acc.ledger.length + 1);

    wallet.debit(user, bet, "mines bet");

    const round = {
      bet: bet,
      mineCount: mineCount,
      tiles: cfg.mines.tiles,
      mines: mines.layout(cfg.mines.tiles, mineCount, serverSeed, clientSeed, nonce),
      picks: [],
      serverSeed: serverSeed,
      commit: mines.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      at: new Date().toISOString()
    };
    wallet.setRound(user, round);

    H.json(res, 201, {
      round: roundForClient(round, false),
      rules: boardRules(),
      ladder: mines.ladder(cfg.mines.tiles, mineCount, cfg.mines.edge),
      wallet: walletState(user)
    });
  });
}

function routeMinesPick(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const round = wallet.round(user);
    if (!round) { return H.fail(res, 409, "no round is open"); }

    const tile = Math.floor(Number(body.tile));
    const tiles = round.tiles || cfg.mines.tiles;
    if (!mines.isTile(tiles, tile)) { return H.fail(res, 400, "that tile is not on the board"); }
    if (round.picks.indexOf(tile) !== -1) { return H.fail(res, 409, "that tile is already open"); }

    if (round.mines.indexOf(tile) !== -1) {
      wallet.clearRound(user);
      return H.json(res, 200, {
        lost: true,
        tile: tile,
        round: roundForClient(round, true, round.serverSeed, tile),
        wallet: walletState(user)
      });
    }

    round.picks.push(tile);
    const safe = tiles - round.mineCount;

    /* The board cleared: there is nothing left to pick, so the round pays
       out by itself rather than waiting for a cash out that cannot come. */
    if (round.picks.length >= safe) {
      const payout = Math.floor(round.bet * mines.multiplier(tiles, round.mineCount, safe, cfg.mines.edge));
      wallet.clearRound(user);
      if (payout > 0) { wallet.credit(user, payout, "mines cleared"); }
      return H.json(res, 200, {
        cleared: true,
        tile: tile,
        payout: payout,
        round: roundForClient(round, true, round.serverSeed, null),
        wallet: walletState(user)
      });
    }

    wallet.setRound(user, round);
    H.json(res, 200, {
      tile: tile,
      round: roundForClient(round, false),
      wallet: walletState(user)
    });
  });
}

function routeMinesCashout(req, res, user) {
  const round = wallet.round(user);
  if (!round) { return H.fail(res, 409, "no round is open"); }
  if (round.picks.length === 0) { return H.fail(res, 409, "open a tile first"); }

  const payout = Math.floor(round.bet *
    mines.multiplier(round.tiles || cfg.mines.tiles, round.mineCount, round.picks.length, cfg.mines.edge));
  wallet.clearRound(user);
  if (payout > 0) { wallet.credit(user, payout, "mines cashout"); }

  H.json(res, 200, {
    payout: payout,
    round: roundForClient(round, true, round.serverSeed, null),
    wallet: walletState(user)
  });
}

/* ---------- the fruit machine ----------

   One call does the whole game: the stake leaves, the reels are read out
   of a seed made for this spin, and anything won comes straight back. A
   spin has no state to keep between calls, so the seed is revealed with
   its result instead of being held for a cash out that never comes. */

function slotRules() {
  return {
    reels: cfg.slots.reels,
    minBet: cfg.slots.minBet,
    maxBet: cfg.slots.maxBet,
    symbols: cfg.slots.symbols.map((sym) => ({
      id: sym.id,
      face: sym.face,
      pay: sym.pay
    })),
    hitRate: Math.round(slots.hitRate(cfg.slots.symbols, cfg.slots.reels) * 10000) / 10000,
    rtp: Math.round(slots.rtp(cfg.slots.symbols, cfg.slots.reels) * 10000) / 10000
  };
}

function routeSlotsState(req, res, user) {
  H.json(res, 200, { rules: slotRules(), wallet: walletState(user) });
}

function routeSlotsSpin(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.slots.minBet || bet > cfg.slots.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.slots.minBet + " to " + cfg.slots.maxBet + " coins");
    }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || slots.newSeed().slice(0, 16);
    const serverSeed = slots.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "slots bet");

    const line = slots.spin(cfg.slots.symbols, cfg.slots.reels, serverSeed, clientSeed, nonce);
    const multiplier = slots.payout(cfg.slots.symbols, line);
    const paid = Math.floor(bet * multiplier);

    if (paid > 0) { wallet.credit(user, paid, "slots win"); }

    H.json(res, 200, {
      line: line,
      multiplier: multiplier,
      payout: paid,
      bet: bet,
      serverSeed: serverSeed,
      commit: slots.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      wallet: walletState(user)
    });
  });
}

/* ---------- the climbing game ----------

   The round lives in the wallet file beside the mines one, under its own
   key, because the stake is taken the moment it starts. The browser draws
   the curve from the same formula the server settles by, so what it shows
   and what it pays cannot drift: the server reads its own clock at the
   moment the cash out lands, and that reading is the whole game. */

function crashRules() {
  return {
    minBet: cfg.crash.minBet,
    maxBet: cfg.crash.maxBet,
    doubleEvery: cfg.crash.doubleEvery,
    edge: cfg.crash.edge
  };
}

function crashRound(user) {
  const acc = wallet.account(user);
  return acc.crash || null;
}

function setCrashRound(user, round) {
  const acc = wallet.account(user);
  if (round) { acc.crash = round; } else { delete acc.crash; }
  wallet.save();
}

function crashForClient(round, done, result) {
  const out = {
    bet: round.bet,
    startedAt: round.startedAt,
    doubleEvery: cfg.crash.doubleEvery,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };
  if (done) {
    out.bustAt = round.bustAt;
    out.serverSeed = round.serverSeed;
    out.lasted = crash.msFor(round.bustAt, cfg.crash.doubleEvery);
    if (result) {
      out.cashedAt = result.cashedAt;
      out.payout = result.payout;
    }
  }
  return out;
}

/* A round whose aeroplane left long ago is closed where it stands. */
function settleStale(user) {
  const round = crashRound(user);
  if (!round) { return null; }

  const age = Date.now() - round.startedAt;
  const reached = crash.multiplierAt(age, cfg.crash.doubleEvery);

  if (reached >= round.bustAt || age > cfg.crash.maxRoundMs) {
    setCrashRound(user, null);
    return round;
  }
  return null;
}

function routeCrashState(req, res, user) {
  const stale = settleStale(user);
  const round = crashRound(user);

  H.json(res, 200, {
    rules: crashRules(),
    round: round ? crashForClient(round, false) : null,
    busted: stale ? crashForClient(stale, true, null) : null,
    now: Date.now(),
    wallet: walletState(user)
  });
}

function routeCrashStart(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    settleStale(user);
    if (crashRound(user)) { return H.fail(res, 409, "your round is still in the air"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.crash.minBet || bet > cfg.crash.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.crash.minBet + " to " + cfg.crash.maxBet + " coins");
    }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || crash.newSeed().slice(0, 16);
    const serverSeed = crash.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "crash bet");

    const round = {
      bet: bet,
      bustAt: crash.bustAt(serverSeed, clientSeed, nonce, cfg.crash.edge),
      serverSeed: serverSeed,
      commit: crash.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      startedAt: Date.now()
    };
    setCrashRound(user, round);

    H.json(res, 201, {
      rules: crashRules(),
      round: crashForClient(round, false),
      now: Date.now(),
      wallet: walletState(user)
    });
  });
}

function routeCrashCashout(req, res, user) {
  const round = crashRound(user);
  if (!round) { return H.fail(res, 409, "no round is in the air"); }

  const reached = crash.multiplierAt(Date.now() - round.startedAt, cfg.crash.doubleEvery);

  /* The clock is read here, on the server, and nowhere else: a cash out
     that arrives after the bust is a loss however early it was clicked. */
  if (reached >= round.bustAt) {
    setCrashRound(user, null);
    return H.json(res, 200, {
      lost: true,
      round: crashForClient(round, true, null),
      wallet: walletState(user)
    });
  }

  const payout = Math.floor(round.bet * reached);
  setCrashRound(user, null);
  if (payout > 0) { wallet.credit(user, payout, "crash cashout"); }

  H.json(res, 200, {
    lost: false,
    cashedAt: reached,
    payout: payout,
    round: crashForClient(round, true, { cashedAt: reached, payout: payout }),
    wallet: walletState(user)
  });
}

/* ---------- turning coins into a cut ----------

   A tier is taken here and becomes a voucher: a percentage off one named
   plan, spendable once. The coins leave straight away, which is what
   makes it a purchase rather than a wish, and the voucher carries the
   plan it belongs to so a cut meant for a month cannot land on a
   lifetime. */

function voucherLive(v) {
  if (v.usedOn) { return false; }
  if (!cfg.redeem.expiresDays) { return true; }
  return Date.now() - new Date(v.at).getTime() < cfg.redeem.expiresDays * 86400000;
}

function redeemState(user) {
  const coins = wallet.balance(user);

  return {
    enabled: cfg.redeem.enabled !== false,
    coins: coins,
    expiresDays: cfg.redeem.expiresDays,
    tiers: cfg.redeem.tiers.map((t) => {
      const plan = cfg.plans[t.plan] || {};
      return {
        id: t.id,
        plan: t.plan,
        planLabel: plan.label || t.plan,
        price: plan.price,
        percent: t.percent,
        coins: t.coins,
        saves: plan.price ? Math.round(plan.price * t.percent) / 100 : null,
        affordable: coins >= t.coins
      };
    }),
    vouchers: wallet.vouchers(user).map((v) => ({
      code: v.code,
      plan: v.plan,
      planLabel: (cfg.plans[v.plan] || {}).label || v.plan,
      percent: v.percent,
      at: v.at,
      usedOn: v.usedOn || null,
      live: voucherLive(v)
    }))
  };
}

function routeRedeemState(req, res, user) {
  H.json(res, 200, redeemState(user));
}

function routeRedeem(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (cfg.redeem.enabled === false) { return H.fail(res, 409, "the desk is closed"); }

    const wanted = String(body.tier || "");
    const tier = cfg.redeem.tiers.filter((t) => t.id === wanted)[0];
    if (!tier) { return H.fail(res, 400, "unknown tier"); }

    const plan = cfg.plans[tier.plan];
    if (!plan) { return H.fail(res, 409, "that plan is not on sale"); }

    if (wallet.balance(user) < tier.coins) {
      return H.fail(res, 402, "that one costs " + tier.coins + " coins");
    }

    wallet.debit(user, tier.coins, "redeem " + tier.percent + "% " + plan.label);

    const code = "HZ-" + tier.percent + "-" +
      crypto.randomBytes(4).toString("hex").toUpperCase();

    const voucher = wallet.addVoucher(user, {
      code: code,
      plan: tier.plan,
      percent: tier.percent,
      coins: tier.coins,
      at: new Date().toISOString(),
      usedOn: null
    });

    H.json(res, 201, { voucher: voucher, state: redeemState(user) });
  });
}

/* ---------- the road game ----------

   The round sits in the wallet file, beside the mines and jet ones,
   because the stake is taken when it starts. A step is a question the
   server answers from the seed it drew before the round began; the
   browser is told clear or not, never what the next lane holds. */

function chickenRules() {
  return {
    minBet: cfg.chicken.minBet,
    maxBet: cfg.chicken.maxBet,
    defaultLane: cfg.chicken.defaultLane,
    edge: cfg.chicken.edge,
    levels: cfg.chicken.lanes.map((level) => ({
      id: level.id,
      label: level.label,
      lanes: level.lanes,
      survive: level.survive,
      first: chicken.multiplier(level.survive, 1, cfg.chicken.edge)
    }))
  };
}

function chickenLevel(id) {
  return cfg.chicken.lanes.filter((level) => level.id === id)[0] || null;
}

function chickenRound(user) {
  const acc = wallet.account(user);
  return acc.chicken || null;
}

function setChickenRound(user, round) {
  const acc = wallet.account(user);
  if (round) { acc.chicken = round; } else { delete acc.chicken; }
  wallet.save();
}

function chickenForClient(round, done, payout) {
  const level = chickenLevel(round.level) || { lanes: 0, survive: 0.5, label: round.level };

  const out = {
    bet: round.bet,
    level: round.level,
    label: level.label,
    lanes: level.lanes,
    step: round.step,
    multiplier: chicken.multiplier(level.survive, round.step, cfg.chicken.edge),
    next: round.step + 1 <= level.lanes
      ? chicken.multiplier(level.survive, round.step + 1, cfg.chicken.edge)
      : null,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };

  if (done) {
    out.serverSeed = round.serverSeed;
    out.road = chicken.road(round.serverSeed, round.clientSeed, round.nonce,
      level.lanes, level.survive);
    if (payout !== undefined && payout !== null) { out.payout = payout; }
  }

  return out;
}

function routeChickenState(req, res, user) {
  const round = chickenRound(user);
  const level = round ? chickenLevel(round.level) : null;

  H.json(res, 200, {
    rules: chickenRules(),
    round: round ? chickenForClient(round, false) : null,
    ladder: level ? chicken.ladder(level.survive, level.lanes, cfg.chicken.edge) : null,
    wallet: walletState(user)
  });
}

function routeChickenStart(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (chickenRound(user)) { return H.fail(res, 409, "finish the crossing you have open"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.chicken.minBet || bet > cfg.chicken.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.chicken.minBet + " to " + cfg.chicken.maxBet + " coins");
    }

    const level = chickenLevel(String(body.level || cfg.chicken.defaultLane));
    if (!level) { return H.fail(res, 400, "unknown difficulty"); }

    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || chicken.newSeed().slice(0, 16);
    const serverSeed = chicken.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "chicken bet");

    const round = {
      bet: bet,
      level: level.id,
      step: 0,
      serverSeed: serverSeed,
      commit: chicken.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      at: new Date().toISOString()
    };
    setChickenRound(user, round);

    H.json(res, 201, {
      rules: chickenRules(),
      round: chickenForClient(round, false),
      ladder: chicken.ladder(level.survive, level.lanes, cfg.chicken.edge),
      wallet: walletState(user)
    });
  });
}

function routeChickenStep(req, res, user) {
  const round = chickenRound(user);
  if (!round) { return H.fail(res, 409, "no crossing is open"); }

  const level = chickenLevel(round.level);
  if (!level) {
    setChickenRound(user, null);
    return H.fail(res, 409, "that difficulty is gone from the config");
  }

  const step = round.step + 1;
  const clear = chicken.laneClear(round.serverSeed, round.clientSeed, round.nonce,
    step, level.survive);

  if (!clear) {
    setChickenRound(user, null);
    return H.json(res, 200, {
      lost: true,
      lane: step,
      round: chickenForClient(round, true, 0),
      wallet: walletState(user)
    });
  }

  round.step = step;

  /* The far pavement: there is nothing left to cross, so it pays out by
     itself rather than waiting for a cash out that cannot come. */
  if (round.step >= level.lanes) {
    const payout = Math.floor(round.bet *
      chicken.multiplier(level.survive, level.lanes, cfg.chicken.edge));
    setChickenRound(user, null);
    if (payout > 0) { wallet.credit(user, payout, "chicken home"); }

    return H.json(res, 200, {
      home: true,
      lane: step,
      payout: payout,
      round: chickenForClient(round, true, payout),
      wallet: walletState(user)
    });
  }

  setChickenRound(user, round);
  H.json(res, 200, {
    lane: step,
    round: chickenForClient(round, false),
    wallet: walletState(user)
  });
}

function routeChickenCashout(req, res, user) {
  const round = chickenRound(user);
  if (!round) { return H.fail(res, 409, "no crossing is open"); }
  if (round.step === 0) { return H.fail(res, 409, "cross a lane first"); }

  const level = chickenLevel(round.level);
  const payout = Math.floor(round.bet *
    chicken.multiplier(level.survive, round.step, cfg.chicken.edge));

  setChickenRound(user, null);
  if (payout > 0) { wallet.credit(user, payout, "chicken cashout"); }

  H.json(res, 200, {
    payout: payout,
    round: chickenForClient(round, true, payout),
    wallet: walletState(user)
  });
}

/* ---------- ice fishing ----------

   One hole at a time. A fish multiplies what is on the line, the pike
   takes it, and the player stops whenever they like. The lake is drawn
   from the seed before the first line goes in: which hole the player
   clicks decides nothing, the order they pull in does. */

function iceRules() {
  return {
    minBet: cfg.ice.minBet,
    maxBet: cfg.ice.maxBet,
    holes: cfg.ice.holes,
    trapChance: cfg.ice.trapChance,
    fish: cfg.ice.fish.map((f) => ({ id: f.id, face: f.face, size: f.size })),
    stepValue: Math.round(ice.stepValue(cfg.ice.trapChance, cfg.ice.fish) * 10000) / 10000
  };
}

function iceRound(user) {
  const acc = wallet.account(user);
  return acc.ice || null;
}

function setIceRound(user, round) {
  const acc = wallet.account(user);
  if (round) { acc.ice = round; } else { delete acc.ice; }
  wallet.save();
}

function iceForClient(round, done, payout) {
  const out = {
    bet: round.bet,
    holes: cfg.ice.holes,
    pulled: round.pulled,          // the holes opened so far, in order
    caught: round.caught,          // what came out of each
    multiplier: Math.floor(round.line * 100) / 100,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };

  if (done) {
    out.serverSeed = round.serverSeed;
    out.lake = ice.lake(round.serverSeed, round.clientSeed, round.nonce,
      cfg.ice.holes, cfg.ice.trapChance, cfg.ice.fish);
    if (payout !== undefined && payout !== null) { out.payout = payout; }
  }

  return out;
}

function routeIceState(req, res, user) {
  const round = iceRound(user);
  H.json(res, 200, {
    rules: iceRules(),
    round: round ? iceForClient(round, false) : null,
    wallet: walletState(user)
  });
}

function routeIceStart(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (iceRound(user)) { return H.fail(res, 409, "finish the line you have out"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.ice.minBet || bet > cfg.ice.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.ice.minBet + " to " + cfg.ice.maxBet + " coins");
    }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || ice.newSeed().slice(0, 16);
    const serverSeed = ice.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "ice bet");

    const round = {
      bet: bet,
      step: 0,
      line: 1,
      pulled: [],
      caught: [],
      serverSeed: serverSeed,
      commit: ice.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      at: new Date().toISOString()
    };
    setIceRound(user, round);

    H.json(res, 201, {
      rules: iceRules(),
      round: iceForClient(round, false),
      wallet: walletState(user)
    });
  });
}

function routeIcePull(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const round = iceRound(user);
    if (!round) { return H.fail(res, 409, "no line is out"); }

    const hole = Math.floor(Number(body.hole));
    if (!isFinite(hole) || hole < 1 || hole > cfg.ice.holes) {
      return H.fail(res, 400, "that hole is not on the ice");
    }
    if (round.pulled.indexOf(hole) !== -1) { return H.fail(res, 409, "that hole is open already"); }

    /* The seed is read at the position in the order, not at the hole the
       player clicked: the lake was drawn before any of them was picked,
       and clicking left or right cannot change what comes next. */
    const step = round.step + 1;
    const found = ice.open(round.serverSeed, round.clientSeed, round.nonce,
      step, cfg.ice.trapChance, cfg.ice.fish);

    round.step = step;
    round.pulled.push(hole);
    round.caught.push(found);

    if (found.trap) {
      setIceRound(user, null);
      return H.json(res, 200, {
        lost: true,
        hole: hole,
        found: found,
        round: iceForClient(round, true, 0),
        wallet: walletState(user)
      });
    }

    round.line *= found.size;

    if (round.step >= cfg.ice.holes) {
      const payout = Math.floor(round.bet * round.line);
      setIceRound(user, null);
      if (payout > 0) { wallet.credit(user, payout, "ice cleared"); }

      return H.json(res, 200, {
        cleared: true,
        hole: hole,
        found: found,
        payout: payout,
        round: iceForClient(round, true, payout),
        wallet: walletState(user)
      });
    }

    setIceRound(user, round);
    H.json(res, 200, {
      hole: hole,
      found: found,
      round: iceForClient(round, false),
      wallet: walletState(user)
    });
  });
}

function routeIceCashout(req, res, user) {
  const round = iceRound(user);
  if (!round) { return H.fail(res, 409, "no line is out"); }
  if (round.step === 0) { return H.fail(res, 409, "pull a hole first"); }

  const payout = Math.floor(round.bet * round.line);
  setIceRound(user, null);
  if (payout > 0) { wallet.credit(user, payout, "ice cashout"); }

  H.json(res, 200, {
    payout: payout,
    round: iceForClient(round, true, payout),
    wallet: walletState(user)
  });
}

/* ---------- the coin ----------
   One call: the stake leaves, the toss is read from a seed made for it,
   and a right guess comes straight back doubled, less the edge. */

function flipRules() {
  return {
    minBet: cfg.flip.minBet,
    maxBet: cfg.flip.maxBet,
    pays: flip.payout(cfg.flip.edge)
  };
}

function routeFlipState(req, res, user) {
  H.json(res, 200, { rules: flipRules(), wallet: walletState(user) });
}

function routeFlip(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.flip.minBet || bet > cfg.flip.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.flip.minBet + " to " + cfg.flip.maxBet + " coins");
    }

    const call = String(body.call || "");
    if (call !== "heads" && call !== "tails") { return H.fail(res, 400, "heads or tails"); }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || flip.newSeed().slice(0, 16);
    const serverSeed = flip.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "flip bet");

    const landed = flip.toss(serverSeed, clientSeed, nonce);
    const won = landed === call;
    const paid = won ? Math.floor(bet * flip.payout(cfg.flip.edge)) : 0;
    if (paid > 0) { wallet.credit(user, paid, "flip win"); }

    H.json(res, 200, {
      called: call,
      landed: landed,
      won: won,
      payout: paid,
      serverSeed: serverSeed,
      commit: flip.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      wallet: walletState(user)
    });
  });
}

/* ---------- the tower ----------
   Nine floors, laid out from the seed before the first pick. */

function towerLevel(id) {
  return cfg.tower.levels.filter((level) => level.id === id)[0] || null;
}

function towerRules() {
  return {
    minBet: cfg.tower.minBet,
    maxBet: cfg.tower.maxBet,
    floors: cfg.tower.floors,
    edge: cfg.tower.edge,
    defaultLevel: cfg.tower.defaultLevel,
    levels: cfg.tower.levels.map((level) => ({
      id: level.id,
      label: level.label,
      tiles: level.tiles,
      skulls: level.skulls,
      first: tower.multiplier(level.tiles, level.skulls, 1, cfg.tower.edge)
    }))
  };
}

function towerRound(user) {
  const acc = wallet.account(user);
  return acc.tower || null;
}

function setTowerRound(user, round) {
  const acc = wallet.account(user);
  if (round) { acc.tower = round; } else { delete acc.tower; }
  wallet.save();
}

function towerForClient(round, done, payout) {
  const level = towerLevel(round.level) || { tiles: 3, skulls: 1, label: round.level };

  const out = {
    bet: round.bet,
    level: round.level,
    label: level.label,
    tiles: level.tiles,
    skulls: level.skulls,
    floors: cfg.tower.floors,
    climbed: round.climbed,
    picks: round.picks,
    multiplier: tower.multiplier(level.tiles, level.skulls, round.climbed, cfg.tower.edge),
    next: round.climbed + 1 <= cfg.tower.floors
      ? tower.multiplier(level.tiles, level.skulls, round.climbed + 1, cfg.tower.edge)
      : null,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };

  if (done) {
    out.serverSeed = round.serverSeed;
    out.tower = tower.tower(round.serverSeed, round.clientSeed, round.nonce,
      cfg.tower.floors, level.tiles, level.skulls);
    if (payout !== undefined && payout !== null) { out.payout = payout; }
  }

  return out;
}

function routeTowerState(req, res, user) {
  const round = towerRound(user);
  const level = round ? towerLevel(round.level) : null;

  H.json(res, 200, {
    rules: towerRules(),
    round: round ? towerForClient(round, false) : null,
    ladder: level ? tower.ladder(level.tiles, level.skulls, cfg.tower.floors, cfg.tower.edge) : null,
    wallet: walletState(user)
  });
}

function routeTowerStart(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (towerRound(user)) { return H.fail(res, 409, "finish the climb you have open"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.tower.minBet || bet > cfg.tower.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.tower.minBet + " to " + cfg.tower.maxBet + " coins");
    }

    const level = towerLevel(String(body.level || cfg.tower.defaultLevel));
    if (!level) { return H.fail(res, 400, "unknown difficulty"); }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || tower.newSeed().slice(0, 16);
    const serverSeed = tower.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "tower bet");

    const round = {
      bet: bet,
      level: level.id,
      climbed: 0,
      picks: [],
      serverSeed: serverSeed,
      commit: tower.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      at: new Date().toISOString()
    };
    setTowerRound(user, round);

    H.json(res, 201, {
      rules: towerRules(),
      round: towerForClient(round, false),
      ladder: tower.ladder(level.tiles, level.skulls, cfg.tower.floors, cfg.tower.edge),
      wallet: walletState(user)
    });
  });
}

function routeTowerPick(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const round = towerRound(user);
    if (!round) { return H.fail(res, 409, "no climb is open"); }

    const level = towerLevel(round.level);
    if (!level) {
      setTowerRound(user, null);
      return H.fail(res, 409, "that difficulty is gone from the config");
    }

    const tile = Math.floor(Number(body.tile));
    if (!isFinite(tile) || tile < 0 || tile >= level.tiles) {
      return H.fail(res, 400, "that tile is not on this floor");
    }

    const floor = round.climbed + 1;
    const safe = tower.floorSafe(round.serverSeed, round.clientSeed, round.nonce,
      floor, level.tiles, level.skulls);
    const clear = safe.indexOf(tile) !== -1;

    round.picks.push({ floor: floor, tile: tile, safe: clear, row: safe });

    if (!clear) {
      setTowerRound(user, null);
      return H.json(res, 200, {
        lost: true,
        floor: floor,
        tile: tile,
        safe: safe,
        round: towerForClient(round, true, 0),
        wallet: walletState(user)
      });
    }

    round.climbed = floor;

    if (round.climbed >= cfg.tower.floors) {
      const payout = Math.floor(round.bet *
        tower.multiplier(level.tiles, level.skulls, cfg.tower.floors, cfg.tower.edge));
      setTowerRound(user, null);
      if (payout > 0) { wallet.credit(user, payout, "tower top"); }

      return H.json(res, 200, {
        top: true,
        floor: floor,
        tile: tile,
        safe: safe,
        payout: payout,
        round: towerForClient(round, true, payout),
        wallet: walletState(user)
      });
    }

    setTowerRound(user, round);
    H.json(res, 200, {
      floor: floor,
      tile: tile,
      safe: safe,
      round: towerForClient(round, false),
      wallet: walletState(user)
    });
  });
}

function routeTowerCashout(req, res, user) {
  const round = towerRound(user);
  if (!round) { return H.fail(res, 409, "no climb is open"); }
  if (round.climbed === 0) { return H.fail(res, 409, "take a floor first"); }

  const level = towerLevel(round.level);
  const payout = Math.floor(round.bet *
    tower.multiplier(level.tiles, level.skulls, round.climbed, cfg.tower.edge));

  setTowerRound(user, null);
  if (payout > 0) { wallet.credit(user, payout, "tower cashout"); }

  H.json(res, 200, {
    payout: payout,
    round: towerForClient(round, true, payout),
    wallet: walletState(user)
  });
}

/* ---------- the card table ----------
   The shoe is shuffled from the seed before the deal, so the order of
   every card is settled in advance; the player's choices only decide how
   many of them they see. */

function bjRules() {
  return {
    minBet: cfg.blackjack.minBet,
    maxBet: cfg.blackjack.maxBet,
    decks: cfg.blackjack.decks
  };
}

function bjRound(user) {
  const acc = wallet.account(user);
  return acc.bj || null;
}

function setBjRound(user, round) {
  const acc = wallet.account(user);
  if (round) { acc.bj = round; } else { delete acc.bj; }
  wallet.save();
}

function bjForClient(round, done, outcome) {
  const out = {
    bet: round.bet,
    staked: round.staked,
    player: round.player,
    playerScore: blackjack.score(round.player).total,
    dealer: done ? round.dealer : [round.dealer[0]],
    dealerScore: done ? blackjack.score(round.dealer).total
      : blackjack.score([round.dealer[0]]).total,
    doubled: round.doubled,
    canDouble: !done && round.player.length === 2 && !round.doubled,
    commit: round.commit,
    clientSeed: round.clientSeed,
    nonce: round.nonce,
    open: !done
  };

  if (done) {
    out.serverSeed = round.serverSeed;
    out.result = outcome ? outcome.result : null;
    out.payout = outcome ? outcome.pays : 0;
  }

  return out;
}

function bjFinish(user, round, res) {
  const played = blackjack.playDealer(round.dealer, round.shoe, round.at);
  round.dealer = played.hand;
  round.at = played.at;

  const outcome = blackjack.settle(round.player, round.dealer, round.staked);
  setBjRound(user, null);
  if (outcome.pays > 0) { wallet.credit(user, outcome.pays, "blackjack " + outcome.result); }

  H.json(res, 200, {
    done: true,
    result: outcome.result,
    payout: outcome.pays,
    round: bjForClient(round, true, outcome),
    wallet: walletState(user)
  });
}

function routeBjState(req, res, user) {
  const round = bjRound(user);
  H.json(res, 200, {
    rules: bjRules(),
    round: round ? bjForClient(round, false) : null,
    wallet: walletState(user)
  });
}

function routeBjDeal(req, res, user) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }
    if (bjRound(user)) { return H.fail(res, 409, "finish the hand you have open"); }

    const bet = Math.floor(Number(body.bet));
    if (!isFinite(bet) || bet < cfg.blackjack.minBet || bet > cfg.blackjack.maxBet) {
      return H.fail(res, 400,
        "the bet goes from " + cfg.blackjack.minBet + " to " + cfg.blackjack.maxBet + " coins");
    }
    if (wallet.balance(user) < bet) { return H.fail(res, 402, "not enough Haze Coins"); }

    const clientSeed = String(body.clientSeed || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)
      || blackjack.newSeed().slice(0, 16);
    const serverSeed = blackjack.newSeed();
    const acc = wallet.account(user);
    const nonce = acc.ledger.length + 1;

    wallet.debit(user, bet, "blackjack bet");

    const shoe = blackjack.shuffle(blackjack.freshShoe(cfg.blackjack.decks),
      serverSeed, clientSeed, nonce);

    const round = {
      bet: bet,
      staked: bet,
      doubled: false,
      shoe: shoe,
      at: 4,
      player: [shoe[0], shoe[2]],
      dealer: [shoe[1], shoe[3]],
      serverSeed: serverSeed,
      commit: blackjack.commit(serverSeed),
      clientSeed: clientSeed,
      nonce: nonce,
      at_: new Date().toISOString()
    };

    /* A blackjack either way settles at once: there is nothing to decide. */
    if (blackjack.isBlackjack(round.player) || blackjack.isBlackjack(round.dealer)) {
      setBjRound(user, round);
      return bjFinish(user, round, res);
    }

    setBjRound(user, round);
    H.json(res, 201, {
      rules: bjRules(),
      round: bjForClient(round, false),
      wallet: walletState(user)
    });
  });
}

function routeBjHit(req, res, user) {
  const round = bjRound(user);
  if (!round) { return H.fail(res, 409, "no hand is open"); }

  round.player.push(round.shoe[round.at]);
  round.at += 1;

  if (blackjack.score(round.player).total > 21) {
    const outcome = { result: "bust", pays: 0 };
    setBjRound(user, null);
    return H.json(res, 200, {
      done: true,
      result: "bust",
      payout: 0,
      round: bjForClient(round, true, outcome),
      wallet: walletState(user)
    });
  }

  setBjRound(user, round);
  H.json(res, 200, { round: bjForClient(round, false), wallet: walletState(user) });
}

function routeBjStand(req, res, user) {
  const round = bjRound(user);
  if (!round) { return H.fail(res, 409, "no hand is open"); }
  bjFinish(user, round, res);
}

function routeBjDouble(req, res, user) {
  const round = bjRound(user);
  if (!round) { return H.fail(res, 409, "no hand is open"); }
  if (round.player.length !== 2 || round.doubled) {
    return H.fail(res, 409, "doubling is for the first two cards");
  }
  if (wallet.balance(user) < round.bet) { return H.fail(res, 402, "not enough Haze Coins"); }

  wallet.debit(user, round.bet, "blackjack double");
  round.staked += round.bet;
  round.doubled = true;

  round.player.push(round.shoe[round.at]);
  round.at += 1;

  if (blackjack.score(round.player).total > 21) {
    const outcome = { result: "bust", pays: 0 };
    setBjRound(user, null);
    return H.json(res, 200, {
      done: true,
      result: "bust",
      payout: 0,
      round: bjForClient(round, true, outcome),
      wallet: walletState(user)
    });
  }

  bjFinish(user, round, res);
}

function routeAdminWallets(req, res) {
  H.json(res, 200, { wallets: wallet.all(), name: cfg.coins.name, short: cfg.coins.short });
}

function routeAdminGrant(req, res) {
  H.readJson(req, 2048, (err, body) => {
    if (err) { return H.fail(res, 400, err.message); }

    const id = String(body.userId || "").replace(/[^0-9A-Za-z_-]/g, "").slice(0, 40);
    if (!id) { return H.fail(res, 400, "which account"); }

    const amount = Math.floor(Number(body.amount));
    if (!isFinite(amount) || amount === 0) { return H.fail(res, 400, "how many coins"); }
    if (Math.abs(amount) > cfg.coins.maxGrant) {
      return H.fail(res, 400, "one grant moves at most " + cfg.coins.maxGrant + " coins");
    }

    const reason = String(body.reason || "from the panel").slice(0, 80);

    try {
      if (amount > 0) { wallet.credit(id, amount, reason); }
      else { wallet.debit(id, -amount, reason); }
    } catch (e) {
      return H.fail(res, 409, e.message);
    }

    H.json(res, 200, { balance: wallet.balance(id), wallets: wallet.all() });
  });
}

function routeAdminOrders(req, res, url) {
  const month = url.searchParams.get("month") || "";
  const status = url.searchParams.get("status") || "";

  let orders = store.allOrders();
  if (month) { orders = orders.filter((o) => monthKeyOf(o.createdAt) === month); }
  if (status) { orders = orders.filter((o) => o.status === status); }

  orders.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  const months = {};
  store.allOrders().forEach((o) => {
    const k = monthKeyOf(o.createdAt);
    if (k) { months[k] = true; }
  });

  H.json(res, 200, {
    orders: orders.map((o) => trimOrder(o, false)),
    months: Object.keys(months).sort().reverse(),
    stats: statsFor(orders)
  });
}

/* ---------- the server ---------- */

/* The timeouts are passed in at construction, with the interval that
   enforces them: node only sweeps its connections every thirty seconds by
   default, so a five-second header limit set on its own would let a
   silent socket sit there for half a minute. */
const server = http.createServer({
  /* Headers are where a cheap attack hides: a megabyte of cookies costs
     this process more than the page does. Sixteen kilobytes is generous
     for a browser and mean for a script. */
  maxHeaderSize: 16384,
  headersTimeout: 5000,
  requestTimeout: 30000,
  keepAliveTimeout: 15000,
  connectionsCheckingInterval: 2000
}, (req, res) => {
  const url = new URL(req.url, "http://" + (req.headers.host || "localhost"));
  const p = url.pathname;
  const method = req.method || "GET";

  /* Hygiene first, because these cost nothing to check and a lot to
     serve: a method nobody uses, a URL the length of a page. */
  if (cfg.guard.enabled) {
    if (cfg.guard.methodsAllowed.indexOf(method) === -1) {
      return H.send(res, 405, "no\n", { "Content-Type": "text/plain; charset=utf-8" });
    }
    if ((req.url || "").length > cfg.guard.maxUrlLength) {
      return H.send(res, 414, "no\n", { "Content-Type": "text/plain; charset=utf-8" });
    }
  }

  /* The origin lock. With a secret set, the only way in is through the
     shield that adds the header; the host's own address answers nothing
     but /healthz. Off by default, because turning it on before
     Cloudflare is in front locks the operator out of their own site. */
  if (cfg.guard.originSecret && p !== "/healthz") {
    const sent = req.headers[cfg.guard.originHeader];
    if (sent !== cfg.guard.originSecret) {
      return H.send(res, 403, "not this way\n", {
        "Content-Type": "text/plain; charset=utf-8"
      });
    }
  }

  /* The door. A refusal is cheap on purpose: a status, two headers and
     nothing read from the socket. */
  if (cfg.guard.enabled && p !== "/healthz") {
    const stop = guard.take(req, budgetFor(p, method), 1, priorityOf(p, method));
    if (stop) {
      /* 503 when the house is simply busy, 429 when this caller is the
         reason: different answers because a client should retry one and
         back off the other. */
      const code = stop.why === "busy" ? 503 : 429;
      return H.send(res, code, stop.why === "busy" ? "busy\n" : "too many requests\n", {
        "Content-Type": "text/plain; charset=utf-8",
        "Retry-After": String(stop.retryAfter)
      });
    }
  }

  /* What the host polls to decide whether this deploy is alive. It says
     what is configured as well, so one request tells you why sign-in is
     refusing without reading the logs. */
  if (p === "/healthz") {
    const secret = cfg.discord.clientSecret;
    return H.json(res, 200, {
      ok: true,
      discordReady: discord.configured(cfg),
      admins: cfg.adminIds.length,
      orders: store.allOrders().length,
      dataDir: cfg.dataDir,
      uptimeSeconds: Math.round(process.uptime()),

      /* Enough to diagnose a refused sign-in, and not one character of the
         secret itself. A length of 64 means the Public Key was copied
         instead of the Client Secret; 32 is the shape of a real one. */
      guard: cfg.guard.enabled
        ? Object.assign({
            on: true,
            trustProxy: cfg.guard.trustProxy,
            originLock: !!cfg.guard.originSecret
          }, guard.stats())
        : { on: false },
      statics: statics.stats(),
      clientId: cfg.discord.clientId,
      secretLength: secret.length,
      secretTrimmed: secret === secret.trim(),
      redirectUri: cfg.discord.redirectUri
    });
  }

  if (p === "/auth/discord" && method === "GET") { return routeAuthStart(req, res); }
  if (p === "/auth/discord/callback" && method === "GET") {
    return void routeAuthCallback(req, res, url);
  }

  if (p.startsWith("/api/")) {
    if (method !== "GET" && !H.sameOrigin(req)) {
      return H.fail(res, 403, "cross-site request refused");
    }

    const user = currentUser(req);

    if (p === "/api/me" && method === "GET") { return routeMe(req, res); }
    if (p === "/api/recent" && method === "GET") { return routeRecent(req, res); }
    if (p === "/api/logout" && method === "POST") { return routeLogout(req, res); }

    if (!user) { return H.fail(res, 401, "verify with Discord first"); }

    if (p === "/api/redeem" && method === "GET") {
      return routeRedeemState(req, res, user);
    }
    if (p === "/api/redeem" && method === "POST") {
      return routeRedeem(req, res, user);
    }
    if (p === "/api/wallet" && method === "GET") {
      return routeWallet(req, res, user);
    }
    if (p === "/api/games/mines" && method === "GET") {
      return routeMinesState(req, res, user);
    }
    if (p === "/api/games/mines/start" && method === "POST") {
      return routeMinesStart(req, res, user);
    }
    if (p === "/api/games/mines/pick" && method === "POST") {
      return routeMinesPick(req, res, user);
    }
    if (p === "/api/games/mines/cashout" && method === "POST") {
      return routeMinesCashout(req, res, user);
    }
    if (p === "/api/games/slots" && method === "GET") {
      return routeSlotsState(req, res, user);
    }
    if (p === "/api/games/slots/spin" && method === "POST") {
      return routeSlotsSpin(req, res, user);
    }
    if (p === "/api/games/crash" && method === "GET") {
      return routeCrashState(req, res, user);
    }
    if (p === "/api/games/crash/start" && method === "POST") {
      return routeCrashStart(req, res, user);
    }
    if (p === "/api/games/crash/cashout" && method === "POST") {
      return routeCrashCashout(req, res, user);
    }
    if (p === "/api/games/chicken" && method === "GET") {
      return routeChickenState(req, res, user);
    }
    if (p === "/api/games/chicken/start" && method === "POST") {
      return routeChickenStart(req, res, user);
    }
    if (p === "/api/games/chicken/step" && method === "POST") {
      return routeChickenStep(req, res, user);
    }
    if (p === "/api/games/chicken/cashout" && method === "POST") {
      return routeChickenCashout(req, res, user);
    }
    if (p === "/api/games/ice" && method === "GET") {
      return routeIceState(req, res, user);
    }
    if (p === "/api/games/ice/start" && method === "POST") {
      return routeIceStart(req, res, user);
    }
    if (p === "/api/games/ice/pull" && method === "POST") {
      return routeIcePull(req, res, user);
    }
    if (p === "/api/games/ice/cashout" && method === "POST") {
      return routeIceCashout(req, res, user);
    }
    if (p === "/api/games/flip" && method === "GET") {
      return routeFlipState(req, res, user);
    }
    if (p === "/api/games/flip/toss" && method === "POST") {
      return routeFlip(req, res, user);
    }
    if (p === "/api/games/tower" && method === "GET") {
      return routeTowerState(req, res, user);
    }
    if (p === "/api/games/tower/start" && method === "POST") {
      return routeTowerStart(req, res, user);
    }
    if (p === "/api/games/tower/pick" && method === "POST") {
      return routeTowerPick(req, res, user);
    }
    if (p === "/api/games/tower/cashout" && method === "POST") {
      return routeTowerCashout(req, res, user);
    }
    if (p === "/api/games/blackjack" && method === "GET") {
      return routeBjState(req, res, user);
    }
    if (p === "/api/games/blackjack/deal" && method === "POST") {
      return routeBjDeal(req, res, user);
    }
    if (p === "/api/games/blackjack/hit" && method === "POST") {
      return routeBjHit(req, res, user);
    }
    if (p === "/api/games/blackjack/stand" && method === "POST") {
      return routeBjStand(req, res, user);
    }
    if (p === "/api/games/blackjack/double" && method === "POST") {
      return routeBjDouble(req, res, user);
    }
    if (p === "/api/admin/wallets" && method === "GET") {
      if (!isAdmin(user)) { return H.fail(res, 403, "not an admin account"); }
      return routeAdminWallets(req, res);
    }
    if (p === "/api/admin/wallets/grant" && method === "POST") {
      if (!isAdmin(user)) { return H.fail(res, 403, "not an admin account"); }
      return routeAdminGrant(req, res);
    }

    if (p === "/api/orders" && method === "POST") {
      return routeCreateOrder(req, res, user);
    }

    if (p === "/api/orders/mine" && method === "GET") {
      const mine = store.ordersOf(user.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        .map((o) => trimOrder(o, false));
      return H.json(res, 200, { orders: mine });
    }

    if (p === "/api/admin/orders" && method === "GET") {
      if (!isAdmin(user)) { return H.fail(res, 403, "not an admin account"); }
      return routeAdminOrders(req, res, url);
    }

    const match = /^\/api\/orders\/([A-Za-z0-9]+)(\/messages|\/stream|\/cancel|\/pictures|\/pictures\/[A-Za-z0-9.\-]+)?$/.exec(p);
    if (match) {
      const order = store.order(match[1]);
      if (!order) { return H.fail(res, 404, "no such delivery"); }
      if (!canSee(order, user)) { return H.fail(res, 403, "not your delivery"); }

      const tail = match[2] || "";

      if (tail === "" && method === "GET") {
        store.markRead(order, isAdmin(user));
        return H.json(res, 200, { order: trimOrder(order, true), isAdmin: isAdmin(user) });
      }
      if (tail === "" && method === "PATCH") {
        if (!isAdmin(user)) { return H.fail(res, 403, "not an admin account"); }
        return routePatchOrder(req, res, order);
      }
      if (tail === "/messages" && method === "POST") {
        return routePostMessage(req, res, user, order);
      }
      if (tail === "/stream" && method === "GET") {
        return routeStream(req, res, user, order);
      }
      if (tail === "/cancel" && method === "POST") {
        return routeCancelOrder(req, res, user, order);
      }
      if (tail === "/pictures" && method === "POST") {
        return routePostPicture(req, res, user, order);
      }
      if (tail.indexOf("/pictures/") === 0 && method === "GET") {
        return routeGetPicture(req, res, order, tail.slice(10));
      }
    }

    return H.fail(res, 404, "no such endpoint");
  }

  if (method !== "GET" && method !== "HEAD") {
    return H.send(res, 405, "method not allowed",
      { "Content-Type": "text/plain; charset=utf-8" });
  }

  /* Served from memory where it fits, streamed from disk where it does
     not, and 404 where there is nothing. */
  const held = statics.serve(req, res, p);
  if (held === true) { return; }

  H.serveStatic(req, res, cfg.siteDir, () => {
    H.send(res, 404, "not found", { "Content-Type": "text/plain; charset=utf-8" });
  });
});

server.on("clientError", (err, socket) => {
  if (socket.writable) { socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); }
});

/* A socket that opens and then dribbles — or says nothing at all — is
   the cheapest way to tie a server up. The limits above end that; this
   is the ceiling on how many sockets the process will hold at all. */
server.maxConnections = cfg.guard.maxConnections;

/* The first line, and the cheapest: an address that is already blocked,
   or already holding its share of sockets, is dropped here — before a
   request line is parsed, before a timer is set, before anything is
   allocated for it. */
if (cfg.guard.enabled) {
  server.on("connection", (socket) => {
    if (!guard.acceptSocket(socket)) { socket.destroy(); return; }
    socket.setNoDelay(true);
  });
}

server.listen(cfg.port, () => {
  const warm = statics.warm();
  console.log("[haze] site on http://localhost:" + cfg.port);
  console.log("[haze] " + warm.files + " files held in memory, " +
    Math.round(warm.bytes / 1024) + " KB");
  console.log("[haze] data in " + cfg.dataDir);

  if (!discord.configured(cfg)) {
    console.log("[haze] Discord sign-in is OFF — set DISCORD_CLIENT_ID and " +
                "DISCORD_CLIENT_SECRET. Everything else runs.");
  }
  if (cfg.adminIds.length === 0) {
    console.log("[haze] no admin ids — set ADMIN_DISCORD_IDS to your own " +
                "Discord user id or nobody can open the panel.");
  }
});

module.exports = { server: server, statsFor: statsFor, store: store };
