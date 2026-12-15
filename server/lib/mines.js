/* The mines game, as arithmetic only.

   Nothing here touches the network, the disk or a player. It lays out a
   board from a seed, says what a round is worth after k safe picks, and
   refuses a bet that does not add up. That makes every rule in the game
   checkable from a test file instead of from a browser.

   Fairness is committed, not promised: the round starts by publishing
   sha256(serverSeed), the board is derived from
   HMAC-SHA256(serverSeed, clientSeed + ":" + nonce), and the serverSeed is
   handed over when the round ends. A finished round can be replayed by
   anyone with those three values and `layout` below. */

"use strict";

const crypto = require("crypto");

const TILES = 25;              // 5 x 5, the board every client draws

/* A stream of numbers from the three seeds. Each four bytes of the HMAC
   chain is one draw; when the chain runs out it is extended by hashing it
   again, so a board of any size is reachable from one seed. */
function stream(serverSeed, clientSeed, nonce) {
  let block = crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce))
    .digest();
  let at = 0;
  let round = 0;

  return function next() {
    if (at + 4 > block.length) {
      round += 1;
      block = crypto.createHmac("sha256", serverSeed)
        .update(String(clientSeed) + ":" + String(nonce) + ":" + round)
        .digest();
      at = 0;
    }
    const value = block.readUInt32BE(at);
    at += 4;
    return value;
  };
}

/* Which tiles hold a mine. A Fisher-Yates shuffle driven by the stream,
   so every arrangement is as likely as every other one. */
function layout(mineCount, serverSeed, clientSeed, nonce) {
  const count = Math.floor(mineCount);
  if (!(count >= 1 && count <= TILES - 1)) {
    throw new Error("mineCount must be between 1 and " + (TILES - 1));
  }

  const order = [];
  for (let i = 0; i < TILES; i += 1) { order.push(i); }

  const next = stream(serverSeed, clientSeed, nonce);
  for (let i = TILES - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }

  return order.slice(0, count).sort((a, b) => a - b);
}

/* The fair multiplier after k safe picks: the reciprocal of the chance of
   having got that far, less the house edge.

      chance = C(tiles - mines, k) / C(tiles, k)

   Written as a running product so it never builds a number big enough to
   lose precision. k = 0 is a round that has not started paying yet, which
   is worth exactly the stake. */
function multiplier(mineCount, picks, edge) {
  const mines = Math.floor(mineCount);
  const k = Math.floor(picks);
  const cut = typeof edge === "number" ? edge : 0;

  if (k <= 0) { return 1; }
  if (!(mines >= 1 && mines <= TILES - 1)) {
    throw new Error("mineCount out of range");
  }
  if (k > TILES - mines) {
    throw new Error("more safe picks than there are safe tiles");
  }

  let value = 1;
  for (let i = 0; i < k; i += 1) {
    value *= (TILES - i) / (TILES - mines - i);
  }

  const paid = value * (1 - cut);
  return Math.max(1, Math.round(paid * 10000) / 10000);
}

/* Every multiplier a board can reach, for the strip the client draws above
   the grid. Index 0 is one pick. */
function ladder(mineCount, edge) {
  const safe = TILES - Math.floor(mineCount);
  const out = [];
  for (let k = 1; k <= safe; k += 1) {
    out.push(multiplier(mineCount, k, edge));
  }
  return out;
}

/* A tile index the player may send. Anything else is a bad request, not a
   silent clamp: a client that asks for tile 99 has a bug worth seeing. */
function isTile(value) {
  return Number.isInteger(value) && value >= 0 && value < TILES;
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  TILES: TILES,
  layout: layout,
  multiplier: multiplier,
  ladder: ladder,
  isTile: isTile,
  commit: commit,
  newSeed: newSeed
};
