/* The mines game, as arithmetic only.

   Nothing here touches the network, the disk or a player. It lays out a
   board from a seed, says what a round is worth after k safe picks, and
   refuses a bet that does not add up. That makes every rule in the game
   checkable from a test file instead of from a browser.

   The board size is an argument, never a constant baked into a formula:
   a smaller board with the same mines is a harder game, and that is the
   dial the config turns.

   Fairness is committed, not promised: the round starts by publishing
   sha256(serverSeed), the board is derived from
   HMAC-SHA256(serverSeed, clientSeed + ":" + nonce), and the serverSeed is
   handed over when the round ends. A finished round can be replayed by
   anyone with those three values and `layout` below. */

"use strict";

const crypto = require("crypto");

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

function checkBoard(tiles, mineCount) {
  const size = Math.floor(tiles);
  const count = Math.floor(mineCount);

  if (!(size >= 4 && size <= 100)) {
    throw new Error("a board holds between 4 and 100 tiles");
  }
  if (!(count >= 1 && count <= size - 1)) {
    throw new Error("mineCount must be between 1 and " + (size - 1));
  }
  return { size: size, count: count };
}

/* Which tiles hold a mine. A Fisher-Yates shuffle driven by the stream,
   so every arrangement is as likely as every other one. */
function layout(tiles, mineCount, serverSeed, clientSeed, nonce) {
  const board = checkBoard(tiles, mineCount);

  const order = [];
  for (let i = 0; i < board.size; i += 1) { order.push(i); }

  const next = stream(serverSeed, clientSeed, nonce);
  for (let i = board.size - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }

  return order.slice(0, board.count).sort((a, b) => a - b);
}

/* The fair multiplier after k safe picks: the reciprocal of the chance of
   having got that far, less the house edge.

      chance = C(tiles - mines, k) / C(tiles, k)

   Written as a running product so it never builds a number big enough to
   lose precision. k = 0 is a round that has not started paying yet, which
   is worth exactly the stake. */
function multiplier(tiles, mineCount, picks, edge) {
  const board = checkBoard(tiles, mineCount);
  const k = Math.floor(picks);
  const cut = typeof edge === "number" ? edge : 0;

  if (k <= 0) { return 1; }
  if (k > board.size - board.count) {
    throw new Error("more safe picks than there are safe tiles");
  }

  let value = 1;
  for (let i = 0; i < k; i += 1) {
    value *= (board.size - i) / (board.size - board.count - i);
  }

  const paid = value * (1 - cut);
  return Math.max(1, Math.round(paid * 10000) / 10000);
}

/* Every multiplier a board can reach, for the strip the client draws above
   the grid. Index 0 is one pick. */
function ladder(tiles, mineCount, edge) {
  const board = checkBoard(tiles, mineCount);
  const safe = board.size - board.count;
  const out = [];
  for (let k = 1; k <= safe; k += 1) {
    out.push(multiplier(board.size, board.count, k, edge));
  }
  return out;
}

/* A tile index the player may send. Anything else is a bad request, not a
   silent clamp: a client that asks for tile 99 has a bug worth seeing. */
function isTile(tiles, value) {
  return Number.isInteger(value) && value >= 0 && value < Math.floor(tiles);
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  layout: layout,
  multiplier: multiplier,
  ladder: ladder,
  isTile: isTile,
  commit: commit,
  newSeed: newSeed
};
