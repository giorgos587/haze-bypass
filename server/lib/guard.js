/* The doorman, second edition.

   Four lines of defence, cheapest first:

     1. the socket        — how many a single address, and a single /24 or
                            /64, may hold open at once, refused before a
                            byte is read
     2. the ban list      — an address that has already been told to stop
                            is dropped at the socket, with no reply
     3. the budgets       — per address and per subnet, one pot per kind
                            of work, refilled every minute
     4. load shedding     — when the event loop starts lagging, the cheap
                            traffic is turned away first so the paid work
                            still lands

   Escalation runs through all of it: a first overrun costs a minute, the
   next five, then thirty, then an hour. Someone who keeps hammering is
   held at the socket, which costs this process almost nothing and costs
   them a connection every time.

   What this still is not: protection from a real volumetric flood. If the
   pipe to the host fills, nothing inside the process matters. Put a shield
   in front of the domain; this is what keeps the day going when a few
   thousand requests a second arrive anyway. */

"use strict";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/* How long each successive overrun costs. */
const LADDER = [1 * MINUTE, 5 * MINUTE, 30 * MINUTE, 60 * MINUTE];

function addressOf(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers ? req.headers["x-forwarded-for"] : null;
    if (typeof fwd === "string" && fwd.length > 0) {
      const first = fwd.split(",")[0].trim();
      if (first) { return first; }
    }
    const real = req.headers
      ? (req.headers["cf-connecting-ip"] || req.headers["x-real-ip"])
      : null;
    if (typeof real === "string" && real.trim()) { return real.trim(); }
  }

  const socket = req.socket || req.connection || req;
  return (socket && socket.remoteAddress) || "unknown";
}

/* A botnet rarely has one address; it often has a hundred next to each
   other. The neighbourhood gets a budget of its own: /24 for IPv4, /64
   for IPv6. */
function subnetOf(address) {
  if (!address || address === "unknown") { return "unknown"; }

  if (address.indexOf(":") !== -1) {
    const parts = address.split(":");
    return parts.slice(0, 4).join(":") + "::/64";
  }

  const quads = address.split(".");
  if (quads.length === 4) { return quads[0] + "." + quads[1] + "." + quads[2] + ".0/24"; }
  return address;
}

class Guard {
  constructor(options) {
    const opt = options || {};

    this.rules = opt.rules || {};
    this.subnetFactor = opt.subnetFactor || 6;     // a /24 may do this much of one address
    this.trustProxy = !!opt.trustProxy;
    this.maxStreams = opt.maxStreams || 4;
    this.maxSocketsPerAddress = opt.maxSocketsPerAddress || 24;
    this.maxSocketsPerSubnet = opt.maxSocketsPerSubnet || 120;
    this.maxBuckets = opt.maxBuckets || 50000;
    this.shedAboveLagMs = opt.shedAboveLagMs || 250;

    /* Siege: every budget shrinks by this much while it is on. The
       switch is meant to be thrown during an attack and thrown back
       after, which is why it is one number and not a rewrite. */
    this.siege = !!opt.siege;
    this.siegeFactor = opt.siegeFactor || 4;

    /* Which budgets, when spent, earn the ladder. Reading pages and
       polling a game you are playing do not: a player who holds a round
       open is not an attacker, and locking them out for five minutes
       over it is the limiter breaking the shop it guards. Writing,
       signing in and uploading do. */
    this.escalate = opt.escalate || ["write", "auth", "upload"];
    this.softSeconds = opt.softSeconds || 5;

    this.buckets = new Map();      // key -> { tokens, at }
    this.strikes = new Map();      // address -> { count, until, at }
    this.sockets = new Map();      // address -> open sockets
    this.subnetSockets = new Map();
    this.streams = new Map();      // address -> open event streams

    this.refused = 0;              // requests turned away since start
    this.dropped = 0;              // sockets dropped at the door
    this.shed = 0;                 // requests shed under load

    this.sweptAt = Date.now();
    this.lag = 0;
    this.watchLag();
  }

  /* The event loop's own delay, measured against the clock. It is the one
     number that says the process is in trouble, whatever the cause. */
  watchLag() {
    let last = Date.now();
    this.lagTimer = setInterval(() => {
      const now = Date.now();
      this.lag = Math.max(0, now - last - 200);
      last = now;
    }, 200);
    if (this.lagTimer.unref) { this.lagTimer.unref(); }
  }

  /* ---------- the ban list ---------- */

  blockedUntil(address) {
    const strike = this.strikes.get(address);
    if (!strike) { return 0; }
    if (strike.until <= Date.now()) { return 0; }
    return strike.until;
  }

  punish(address) {
    const now = Date.now();
    const strike = this.strikes.get(address) || { count: 0, until: 0, at: now };

    /* Strikes cool off: an address that behaved for an hour starts again
       from the first rung rather than carrying a grudge for ever. */
    if (now - strike.at > 60 * MINUTE) { strike.count = 0; }

    strike.count += 1;
    strike.at = now;
    strike.until = now + LADDER[Math.min(strike.count - 1, LADDER.length - 1)];
    this.strikes.set(address, strike);

    return strike.until;
  }

  /* ---------- sockets ---------- */

  /* Called on every new connection, before any byte is read. Returns
     false when the socket should simply be destroyed. */
  acceptSocket(socket) {
    const address = socket.remoteAddress || "unknown";
    const subnet = subnetOf(address);

    if (this.blockedUntil(address)) { this.dropped += 1; return false; }

    const mine = this.sockets.get(address) || 0;
    if (mine >= this.maxSocketsPerAddress) { this.dropped += 1; return false; }

    const neighbours = this.subnetSockets.get(subnet) || 0;
    if (neighbours >= this.maxSocketsPerSubnet) { this.dropped += 1; return false; }

    this.sockets.set(address, mine + 1);
    this.subnetSockets.set(subnet, neighbours + 1);

    socket.once("close", () => {
      const left = (this.sockets.get(address) || 1) - 1;
      if (left <= 0) { this.sockets.delete(address); } else { this.sockets.set(address, left); }

      const near = (this.subnetSockets.get(subnet) || 1) - 1;
      if (near <= 0) { this.subnetSockets.delete(subnet); }
      else { this.subnetSockets.set(subnet, near); }
    });

    return true;
  }

  /* ---------- the budgets ---------- */

  spend(key, rule, cost) {
    const now = Date.now();
    const squeeze = this.siege ? this.siegeFactor : 1;
    const burst = (rule.burst || rule.perMinute) / squeeze;
    const refill = rule.perMinute / squeeze / MINUTE;

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: burst, at: now };
      this.buckets.set(key, bucket);
    }

    bucket.tokens = Math.min(burst, bucket.tokens + (now - bucket.at) * refill);
    bucket.at = now;

    if (bucket.tokens < cost) { return false; }
    bucket.tokens -= cost;
    return true;
  }

  /* One request against one rule. Returns null to let it pass, or
     { retryAfter, why } to refuse it. */
  take(req, ruleName, cost, priority) {
    const rule = this.rules[ruleName] || this.rules.default;
    if (!rule) { return null; }

    const now = Date.now();
    this.sweep(now);

    const address = addressOf(req, this.trustProxy);
    const subnet = subnetOf(address);
    const price = cost || 1;

    const until = this.blockedUntil(address);
    if (until) {
      this.refused += 1;
      return { retryAfter: Math.ceil((until - now) / SECOND), why: "blocked" };
    }

    /* Under load the cheap traffic goes first. Anything marked important
       — signing in, finishing an order, a message in a thread — keeps
       its place until the loop is in real trouble. */
    if (this.lag > this.shedAboveLagMs && priority !== "high") {
      this.shed += 1;
      return { retryAfter: 2, why: "busy" };
    }

    if (!this.spend(address + "|" + ruleName, rule, price)) {
      this.refused += 1;

      if (this.escalate.indexOf(ruleName) === -1) {
        /* Soft: wait a moment and carry on. No ladder, no memory. */
        return { retryAfter: this.softSeconds, why: "rate" };
      }

      const stop = this.punish(address);
      return { retryAfter: Math.ceil((stop - now) / SECOND), why: "rate" };
    }

    /* The neighbourhood pot: wide enough that a household or a campus is
       not punished for sharing an exit, narrow enough that a rack of
       machines on one subnet cannot multiply the limit by fifty. */
    const subnetRule = {
      perMinute: rule.perMinute * this.subnetFactor,
      burst: (rule.burst || rule.perMinute) * this.subnetFactor
    };
    if (!this.spend(subnet + "|net|" + ruleName, subnetRule, price)) {
      this.refused += 1;
      return { retryAfter: 30, why: "subnet" };
    }

    return null;
  }

  /* ---------- streams ---------- */

  openStream(req) {
    const key = addressOf(req, this.trustProxy);
    const open = this.streams.get(key) || 0;
    if (open >= this.maxStreams) { return false; }
    this.streams.set(key, open + 1);
    return true;
  }

  closeStream(req) {
    const key = addressOf(req, this.trustProxy);
    const open = this.streams.get(key) || 0;
    if (open <= 1) { this.streams.delete(key); }
    else { this.streams.set(key, open - 1); }
  }

  /* ---------- housekeeping ---------- */

  sweep(now) {
    if (now - this.sweptAt < 15 * SECOND) { return; }
    this.sweptAt = now;

    if (this.buckets.size > this.maxBuckets) { this.buckets.clear(); }
    else {
      this.buckets.forEach((bucket, key) => {
        if (now - bucket.at > 5 * MINUTE) { this.buckets.delete(key); }
      });
    }

    this.strikes.forEach((strike, key) => {
      if (strike.until < now && now - strike.at > 60 * MINUTE) { this.strikes.delete(key); }
    });
  }

  setSiege(on) { this.siege = !!on; return this.siege; }

  stats() {
    let streams = 0;
    this.streams.forEach((n) => { streams += n; });

    let sockets = 0;
    this.sockets.forEach((n) => { sockets += n; });

    return {
      siege: this.siege,
      buckets: this.buckets.size,
      blocked: this.strikes.size,
      socketsOpen: sockets,
      streamsOpen: streams,
      lagMs: this.lag,
      refused: this.refused,
      dropped: this.dropped,
      shed: this.shed
    };
  }
}

module.exports = { Guard: Guard, addressOf: addressOf, subnetOf: subnetOf };
