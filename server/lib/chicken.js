/* The road game, as arithmetic only.

   A chicken crosses one lane at a time. Each lane it survives is worth
   more than the last; one it does not ends the round. The player may
   stop whenever they like and take what the crossing is worth so far.

   Every lane is decided by the seed, not by a die rolled at the moment:
   the whole road exists before the first step, committed to as a hash,
   and the seed is handed over when the round ends. That means a round
   can be replayed by anyone, and that the server cannot lean on a step
   after seeing how much is riding on it.

   The multiplier is the reciprocal of the chance of having got this far,
   less the house edge:

       after k lanes:  (1 / p^k) * (1 - edge)

   so the return to the player is the same whether they cross one lane or
   twenty: exactly (1 - edge). The edge is the only thing standing between
   this game and a coin toss, and it is one number in the config. */

"use strict";

const crypto = require("crypto");

/* Whether lane number `step` is clear, for this round. Each lane gets its
   own four bytes out of the chain, so no two lanes share a draw. */
function laneClear(serverSeed, clientSeed, nonce, step, survive) {
  const block = crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce) + ":lane:" + String(step))
    .digest();

  /* A float in [0, 1) from the first six bytes: 48 bits, which is every
     bit of precision a double can hold without rounding. */
  const value = block.readUIntBE(0, 6) / Math.pow(2, 48);
  return value < survive;
}

/* The whole road, for the reveal at the end. */
function road(serverSeed, clientSeed, nonce, lanes, survive) {
  const out = [];
  for (let step = 1; step <= lanes; step += 1) {
    out.push(laneClear(serverSeed, clientSeed, nonce, step, survive) ? 1 : 0);
  }
  return out;
}

function multiplier(survive, steps, edge) {
  const k = Math.floor(steps);
  const cut = typeof edge === "number" ? edge : 0;

  if (!(survive > 0 && survive < 1)) { throw new Error("survive must sit between 0 and 1"); }
  if (k <= 0) { return 1; }

  const value = Math.pow(1 / survive, k) * (1 - cut);
  return Math.max(1, Math.floor(value * 100) / 100);
}

/* Every rung of the ladder, for the strip the client draws. */
function ladder(survive, lanes, edge) {
  const out = [];
  for (let k = 1; k <= lanes; k += 1) { out.push(multiplier(survive, k, edge)); }
  return out;
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  laneClear: laneClear,
  road: road,
  multiplier: multiplier,
  ladder: ladder,
  commit: commit,
  newSeed: newSeed
};
