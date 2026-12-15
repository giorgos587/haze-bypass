/* Everything the server needs that is not code.

   Nothing secret is written in this file. The three Discord values and the
   session secret are read from the environment, so they live in your shell
   or in server/.env.cmd, not in the repository.

   Unset values do not stop the server: it starts, serves the site, and
   refuses only the part that needs them, saying so in one line. */

"use strict";

const path = require("path");

function list(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const port = Number(process.env.PORT || 8700);

module.exports = {
  port: port,

  // Where the public site lives, and where orders and messages are written.
  //
  // On Railway (or any host that rebuilds the filesystem on deploy) set
  // DATA_DIR to a mounted volume, /data for example. Left unset it writes
  // beside the code, which is right on your own machine and wrong on a
  // host: there it is wiped every time you push.
  siteDir: path.join(__dirname, "..", "site"),
  dataDir: process.env.DATA_DIR || path.join(__dirname, "data"),

  // From the Discord developer portal, your application → OAuth2.
  // The redirect must be listed there exactly as it is written here.
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID || "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
    redirectUri: process.env.DISCORD_REDIRECT_URI ||
      ("http://localhost:" + port + "/auth/discord/callback"),
    scope: "identify"
  },

  // Discord user ids that get the panel. Yours goes here, comma separated.
  // Developer Mode on in Discord, right click yourself, Copy User ID.
  adminIds: list(process.env.ADMIN_DISCORD_IDS),

  // Left empty, a secret is generated once and kept in data/secret.txt.
  // Changing it signs everyone out, which is the way to end every session.
  sessionSecret: process.env.SESSION_SECRET || "",

  // How long a sign-in lasts, in days.
  sessionDays: 30,

  /* ---------- the doorman ----------

     Per-address budgets, refilled every minute, with a short lock-out
     once one is spent. They keep a script or a bored visitor from
     knocking the process over; a real volumetric flood is stopped at the
     edge in front of this server or not at all. See server/README.md.

     TRUST_PROXY must be on behind Railway, Cloudflare or any other proxy,
     or every visitor shares the proxy's own address and one of them can
     lock out the rest. It must be off when the server is reachable
     directly, or a caller can pick their own bucket with a header. */
  guard: {
    enabled: process.env.GUARD !== "off",
    trustProxy: process.env.TRUST_PROXY === "1" || !!process.env.RAILWAY_ENVIRONMENT,

    // Seconds the door stays shut once a budget is spent.
    blockSeconds: 60,

    // Event streams held open at once, per address.
    maxStreams: 4,

    // Sockets the process will hold at all, flood or not.
    maxConnections: 2000,

    // Sockets one address, and one neighbourhood, may hold open. Refused
    // at the socket, before a byte is read.
    maxSocketsPerAddress: 24,
    maxSocketsPerSubnet: 120,

    // A /24 (or /64) may spend this many times one address's budget: wide
    // enough for a campus behind one exit, narrow enough that a rack of
    // machines next to each other cannot multiply the limit.
    subnetFactor: 6,

    // Event-loop delay, in milliseconds, past which the cheap traffic is
    // turned away so sign-ins and orders still land.
    shedAboveLagMs: 250,

    /* The origin lock. Set ORIGIN_SECRET here and add the same value as a
       header in Cloudflare (Rules -> Transform Rules -> Modify Request
       Header -> set "x-haze-origin" to it). The server then refuses
       anything that did not come through Cloudflare, so the Railway
       address stops being a way round the shield. Empty means off, which
       is right until Cloudflare is actually in front. */
    originSecret: process.env.ORIGIN_SECRET || "",
    originHeader: "x-haze-origin",

    /* Siege: every budget shrinks fourfold. Throw it during an attack
       (SIEGE=1 and redeploy, or leave it off and sleep). */
    siege: process.env.SIEGE === "1",
    siegeFactor: 4,

    // A URL longer than this is a probe, not a visitor.
    maxUrlLength: 2048,

    // Methods the shop has any use for. Anything else is refused before
    // it is routed.
    methodsAllowed: ["GET", "HEAD", "POST", "PATCH", "OPTIONS"],

    /* A budget has to fit what the site actually does. One page of this
       shop is around twenty files; a player with the jet in the air asks
       the server once a second whether it is still up. The numbers below
       are set from those two facts and then doubled, so a real visitor
       never meets the door. */
    rules: {
      // Pages, styles, pictures: a cold page load is ~20 of these.
      default: { perMinute: 600, burst: 300 },

      // Reads behind the session: who am I, my orders, a thread.
      read: { perMinute: 240, burst: 120 },

      // Anything that writes: orders, messages, status moves.
      write: { perMinute: 60, burst: 30 },

      // Sign-in and the callback, where each attempt costs Discord a call.
      auth: { perMinute: 12, burst: 6 },

      // A spin, a tile, a take-off, and the one-a-second poll a round in
      // the air makes.
      play: { perMinute: 300, burst: 150 },

      // Pictures, which cost megabytes.
      upload: { perMinute: 10, burst: 5 }
    },

    /* Spending one of these earns the ladder — a minute, then five, then
       thirty. Everything else gets a five-second "slow down" and no
       memory of it. */
    escalate: ["write", "auth", "upload"]
  },

  /* The plans a buyer can order. The price is fixed here and never read
     from the browser, so a buyer cannot send their own number.
     [prices from the Discord plan posts | public 40 / 20, private 60] */
  plans: {
    lifetime: { label: "Lifetime", group: "Public", price: 40 },
    month: { label: "1 Month", group: "Public", price: 20 },
    private: { label: "Lifetime private", group: "Private", price: 60 }
  },

  // What a buyer may pick at checkout. Anything else is refused.
  methods: ["PayPal", "Paysafecard"],

  // Order states. Revenue counts the two in `earning`.
  statuses: ["open", "paid", "delivered", "cancelled"],
  earning: ["paid", "delivered"],

  // Pictures in the chat: proof of a paysafecard code or a transfer.
  // Only these three types are written, and only up to this many bytes.
  maxPictureBytes: 6 * 1024 * 1024,
  pictureTypes: ["image/png", "image/jpeg", "image/webp"],

  // Chat limits, per message and per minute, so one buyer cannot flood it.
  maxMessageChars: 2000,
  maxMessagesPerMinute: 30,

  // An order a buyer may open while they already have one unfinished.
  maxOpenOrdersPerUser: 3,

  /* ---------- Haze Coins ----------

     Coins are counters inside this site. They buy nothing outside it and
     nothing here turns them back into euros; that line is deliberate and
     the games lean on it.

     Coins arrive two ways: you hand them out from the panel, and an
     order that reaches delivered credits its buyer automatically. */
  coins: {
    name: "Haze Coins",
    short: "HC",

    // Credited per euro of a delivered order. 0 switches that off.
    perEuro: 10,

    // What a wallet starts with the first time its owner signs in.
    welcome: 100,

    // The most one grant from the panel may move, in either direction.
    maxGrant: 100000
  },

  /* The mines board. The edge is the house cut baked into every
     multiplier: 0.03 means a round pays 97% of its fair price. */
  mines: {
    // The board. Fewer tiles with the same mines is a harder game: on
    // sixteen tiles with five mines a first pick survives 11 of 16, where
    // twenty-five tiles and three mines survived 22 of 25.
    tiles: 16,
    cols: 4,

    minBet: 10,
    maxBet: 5000,

    // Three mines on sixteen tiles opens at 1.19x. Five opened at 1.41x,
    // which climbed faster than he wanted.
    minMines: 2,
    maxMines: 12,
    defaultMines: 3,
    edge: 0.03
  },

  /* The fruit machine. Three reels, one line, three of a kind pays and
     nothing else does, so a win lands about one spin in eighteen.

     `weight` is how many places a symbol takes on the reel and `pay` is
     what three of it returns, the stake included. The return of the
     whole machine is counted exactly in the tests rather than guessed:
     raise a pay and it rises with it. */
  slots: {
    reels: 3,
    minBet: 10,
    maxBet: 2000,

    symbols: [
      { id: "cherry", face: "\uD83C\uDF52", weight: 14, pay: 10 },
      { id: "lemon", face: "\uD83C\uDF4B", weight: 11, pay: 17 },
      { id: "plum", face: "\uD83C\uDF47", weight: 8, pay: 30 },
      { id: "bell", face: "\uD83D\uDD14", weight: 5, pay: 67 },
      { id: "diamond", face: "\uD83D\uDC8E", weight: 3, pay: 150 },
      { id: "crown", face: "\uD83D\uDC51", weight: 2, pay: 334 },
      { id: "seven", face: "7\uFE0F\u20E3", weight: 1, pay: 834 }
    ]
  },

  /* The climbing game. A round starts at 1.00x and doubles every
     `doubleEvery` seconds until it busts; the bust point is drawn before
     the round starts. The edge is the share of rounds that bust at 1.00x
     straight away, so cashing out at any target returns about 96.5%. */
  crash: {
    minBet: 10,
    maxBet: 2000,

    // The dial. It is the share of rounds that bust at 1.00x before the
    // curve moves at all, so it lowers the odds of every target at once:
    // 0.03 was one dead round in 33, 0.15 one in 7, 0.30 one in three.
    edge: 0.30,

    doubleEvery: 10,

    // A round is abandoned rather than left open for ever when a tab is
    // closed mid-flight: anything older than this settles on sight.
    maxRoundMs: 10 * 60 * 1000
  },

  /* The coin. A fair toss pays 2x; this one pays 2 * (1 - edge), which
     is the only place the house lives in this game. */
  flip: {
    minBet: 10,
    maxBet: 2000,
    edge: 0.04
  },

  /* The tower. Nine floors; each difficulty says how many tiles a floor
     has and how many of them are skulls. A floor is survived with
     (tiles - skulls) / tiles, so the ladder is that reciprocal. */
  tower: {
    minBet: 10,
    maxBet: 2000,
    floors: 9,
    edge: 0.05,
    defaultLevel: "medium",

    levels: [
      { id: "easy", label: "Easy", tiles: 4, skulls: 1 },
      { id: "medium", label: "Medium", tiles: 3, skulls: 1 },
      { id: "hard", label: "Hard", tiles: 2, skulls: 1 },
      { id: "expert", label: "Expert", tiles: 3, skulls: 2 },
      { id: "master", label: "Master", tiles: 4, skulls: 3 }
    ]
  },

  /* The card table. Six decks, dealer stands on every seventeen,
     blackjack pays 3:2, doubling on the first two cards. Splitting and
     insurance are not implemented, and the table says so rather than
     pretending. */
  blackjack: {
    minBet: 10,
    maxBet: 2000,
    decks: 6
  },

  /* Ice fishing. Every hole is a fish that multiplies what is on the
     line, or a pike that takes it. The edge is one number you can read
     off these two: (1 - trapChance) * the average fish. As written that
     is 0.75 * 1.2555 = 0.9416, so the house keeps about 5.8% whether a
     player pulls once or twelve times. */
  ice: {
    minBet: 10,
    maxBet: 2000,

    // Holes in the ice. Pulling the last one pays out by itself.
    holes: 12,

    // The chance a hole holds the pike instead.
    trapChance: 0.25,

    fish: [
      { id: "roach", face: "\uD83D\uDC1F", size: 1.05, weight: 55 },
      { id: "perch", face: "\uD83D\uDC20", size: 1.20, weight: 28 },
      { id: "salmon", face: "\uD83D\uDC1F", size: 1.60, weight: 12 },
      { id: "whale", face: "\uD83D\uDC33", size: 3.00, weight: 5 }
    ]
  },

  /* The road game. One lane at a time; `survive` is the chance a lane is
     clear, so it is the whole difficulty. The return to the player is
     (1 - edge) at every rung, whichever rung they stop on. */
  chicken: {
    minBet: 10,
    maxBet: 2000,

    /* Taken off every rung, so the return is (1 - edge) wherever the
       player stops. Push it past about 0.06 and the easy road stops
       paying at all on its first lanes, which makes it pointless rather
       than hard. */
    edge: 0.05,

    lanes: [
      { id: "easy", label: "Easy", survive: 0.92, lanes: 24 },
      { id: "medium", label: "Medium", survive: 0.85, lanes: 22 },
      { id: "hard", label: "Hard", survive: 0.72, lanes: 20 },
      { id: "insane", label: "Insane", survive: 0.55, lanes: 15 }
    ],

    defaultLane: "medium"
  },

  /* ---------- turning coins back into something ----------

     Coins buy a cut off a public plan and nothing else: the private one
     is not on this list on purpose. A tier is spent at the moment it is
     taken, and what comes back is a voucher good for one order of that
     plan. The price is still the server's: the voucher only says by how
     much to cut it. */
  redeem: {
    enabled: true,

    // A voucher that is never used is not held for ever.
    expiresDays: 30,

    tiers: [
      { id: "life-20", plan: "lifetime", percent: 20, coins: 20000 },
      { id: "life-10", plan: "lifetime", percent: 10, coins: 10000 },
      { id: "life-5", plan: "lifetime", percent: 5, coins: 5000 },
      { id: "month-10", plan: "month", percent: 10, coins: 10000 },
      { id: "month-5", plan: "month", percent: 5, coins: 5000 }
    ]
  }
};
