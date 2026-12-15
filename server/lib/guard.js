/* The doorman.

   What this is: a cheap, in-process limiter that keeps one machine, one
   script or one bored visitor from knocking the server over — too many
   requests a minute, too many open streams, a body that never ends, a
   connection that is opened and then left to rot.

   What this is not: protection from a real volumetric flood. A hundred
   thousand hosts pointed at the domain are stopped upstream, at the edge
   that terminates TLS, or not at all; nothing written inside the process
   being flooded can help it. The README says so plainly, and so does
   this comment, because a limiter that is sold as more than it is costs
   somebody a night.

   Everything here is memory only. It resets on deploy, which is correct:
   a limiter is a smoothing rule, not a ledger. */

"use strict";

/* A visitor's address. Behind Railway, Cloudflare or any other proxy the
   socket address is the proxy, so the first hop of X-Forwarded-For is
   used instead — but only when the operator says the server really is
   behind one. Trusting that header with no proxy in front lets anyone
   choose their own bucket, which is the same as having no limiter. */
function addressOf(req, trustProxy) {
  if (trustProxy) {
    const fwd = req.headers["x-forwarded-for"];
    if (typeof fwd === "string" && fwd.length > 0) {
      const first = fwd.split(",")[0].trim();
      if (first) { return first; }
    }
    const real = req.headers["cf-connecting-ip"] || req.headers["x-real-ip"];
    if (typeof real === "string" && real.trim()) { return real.trim(); }
  }

  const socket = req.socket || req.connection || {};
  return socket.remoteAddress || "unknown";
}

class Guard {
  /* rules: { name: { perMinute, burst } }, each a bucket of its own, so a
     flood of sign-in attempts cannot eat the budget for reading pages. */
  constructor(options) {
    const opt = options || {};
    this.rules = opt.rules || {};
    this.trustProxy = !!opt.trustProxy;
    this.blockMs = opt.blockMs || 60000;
    this.maxStreams = opt.maxStreams || 4;
    this.maxBuckets = opt.maxBuckets || 20000;

    this.buckets = new Map();     // address + rule -> { tokens, at, until }
    this.streams = new Map();     // address -> open event streams
    this.sweptAt = Date.now();
  }

  /* One request against one rule. Returns null when it may pass, or
     { retryAfter } in seconds when it may not. */
  take(req, ruleName, cost) {
    const rule = this.rules[ruleName] || this.rules.default;
    if (!rule) { return null; }

    const now = Date.now();
    this.sweep(now);

    const key = addressOf(req, this.trustProxy) + "|" + ruleName;
    const burst = rule.burst || rule.perMinute;
    const refillPerMs = rule.perMinute / 60000;

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: burst, at: now, until: 0 };
      this.buckets.set(key, bucket);
    }

    if (bucket.until > now) {
      return { retryAfter: Math.ceil((bucket.until - now) / 1000) };
    }

    bucket.tokens = Math.min(burst, bucket.tokens + (now - bucket.at) * refillPerMs);
    bucket.at = now;

    const price = cost || 1;
    if (bucket.tokens < price) {
      /* Past the limit the door stays shut for a while rather than
         letting one request through every second: a caller that is
         hammering gets a clear stop, and the loop costs them more than
         it costs us. */
      bucket.until = now + this.blockMs;
      return { retryAfter: Math.ceil(this.blockMs / 1000) };
    }

    bucket.tokens -= price;
    return null;
  }

  /* Event streams are held open by design, so they are counted rather
     than rate limited: a handful per address, and the rest refused. */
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

  /* Old buckets are dropped so a long run of one-off visitors cannot
     grow the map without end; past a hard ceiling the whole map goes,
     which costs everyone one refill and nobody anything else. */
  sweep(now) {
    if (now - this.sweptAt < 30000) { return; }
    this.sweptAt = now;

    if (this.buckets.size > this.maxBuckets) {
      this.buckets.clear();
      return;
    }

    this.buckets.forEach((bucket, key) => {
      if (bucket.until > now) { return; }
      if (now - bucket.at > 300000) { this.buckets.delete(key); }
    });
  }

  stats() {
    let streams = 0;
    this.streams.forEach((n) => { streams += n; });
    return { buckets: this.buckets.size, streamsOpen: streams };
  }
}

module.exports = { Guard: Guard, addressOf: addressOf };
