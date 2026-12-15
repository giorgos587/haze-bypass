/* The climbing game, as arithmetic only.

   A round starts at 1.00x and climbs; the player takes the multiplier
   showing when they cash out, and gets nothing if the round busts first.
   Where it busts is decided before the first millisecond and committed to
   as a hash, exactly as the mines board is.

   Two things live here and nowhere else: where a round ends, and what it
   is worth at a given moment. Both are pure functions of a seed and a
   clock, so the server can settle a cash out that arrives late and the
   browser can draw the same curve without being trusted with either.

   The bust point follows the usual form:

       h      = the first 52 bits of HMAC-SHA256(serverSeed, client:nonce)
       bust   = floor((100 * 2^52 - h) / (2^52 - h)) / 100

   which gives 1/x odds of reaching x, less the house edge: one round in
   `1 / edge` busts at 1.00x instead. */

"use strict";

const crypto = require("crypto");

const E = Math.pow(2, 52);

function digest(serverSeed, clientSeed, nonce) {
  return crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce))
    .digest("hex");
}

/* Where this round ends, in multiplier. Never below 1.00. */
function bustAt(serverSeed, clientSeed, nonce, edge) {
  const cut = typeof edge === "number" && edge > 0 ? edge : 0;
  const hex = digest(serverSeed, clientSeed, nonce);
  const h = parseInt(hex.slice(0, 13), 16);

  /* The house's share: one round in every 1/edge is dead on arrival. */
  if (cut > 0) {
    const every = Math.round(1 / cut);
    if (every > 0 && h % every === 0) { return 1; }
  }

  const value = Math.floor((100 * E - h) / (E - h)) / 100;
  return Math.max(1, value);
}

/* What the round is worth `ms` after it started. The curve doubles every
   `doubleEverySeconds`, so the shape is a setting and not a constant. */
function multiplierAt(ms, doubleEverySeconds) {
  const per = (doubleEverySeconds || 10) * 1000;
  if (!(ms > 0)) { return 1; }
  const value = Math.pow(2, ms / per);
  return Math.floor(value * 100) / 100;
}

/* The other way round: when the curve reaches a multiplier. Used to say
   how long a finished round lasted. */
function msFor(multiplier, doubleEverySeconds) {
  const per = (doubleEverySeconds || 10) * 1000;
  if (!(multiplier > 1)) { return 0; }
  return Math.round(Math.log(multiplier) / Math.log(2) * per);
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  bustAt: bustAt,
  multiplierAt: multiplierAt,
  msFor: msFor,
  commit: commit,
  newSeed: newSeed
};
