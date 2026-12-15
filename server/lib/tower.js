/* The tower, as arithmetic only.

   Nine floors, a handful of tiles on each, and some of them are skulls.
   Pick a safe tile and the floor is yours; pick a skull and the climb is
   over. The player may stop on any floor and take what the climb is
   worth.

   Every floor is laid out before the first pick, from the committed seed,
   so the tower exists in full and can be replayed from it afterwards.

   A floor with `tiles` tiles and `skulls` skulls is survived with chance
   (tiles - skulls) / tiles, so the climb after k floors is worth

       (tiles / (tiles - skulls))^k * (1 - edge)

   which is the same arithmetic as every other ladder in this casino. */

"use strict";

const crypto = require("crypto");

/* Which tiles on this floor are safe: `safe` of `tiles`, drawn without
   repetition by a shuffle that comes out of the seed. */
function floorSafe(serverSeed, clientSeed, nonce, floor, tiles, skulls) {
  const order = [];
  for (let i = 0; i < tiles; i += 1) { order.push(i); }

  const block = crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce) + ":floor:" + String(floor))
    .digest();

  let at = 0;
  for (let i = tiles - 1; i > 0; i -= 1) {
    if (at + 4 > block.length) { at = 0; }
    const draw = block.readUInt32BE(at);
    at += 4;

    const j = draw % (i + 1);
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }

  return order.slice(0, Math.max(0, tiles - skulls)).sort((a, b) => a - b);
}

function tower(serverSeed, clientSeed, nonce, floors, tiles, skulls) {
  const out = [];
  for (let floor = 1; floor <= floors; floor += 1) {
    out.push(floorSafe(serverSeed, clientSeed, nonce, floor, tiles, skulls));
  }
  return out;
}

function multiplier(tiles, skulls, climbed, edge) {
  const k = Math.floor(climbed);
  const cut = typeof edge === "number" ? edge : 0;

  if (!(tiles > skulls && skulls >= 1)) { throw new Error("a floor needs at least one of each"); }
  if (k <= 0) { return 1; }

  const value = Math.pow(tiles / (tiles - skulls), k) * (1 - cut);
  return Math.max(1, Math.floor(value * 100) / 100);
}

function ladder(tiles, skulls, floors, edge) {
  const out = [];
  for (let k = 1; k <= floors; k += 1) { out.push(multiplier(tiles, skulls, k, edge)); }
  return out;
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  floorSafe: floorSafe,
  tower: tower,
  multiplier: multiplier,
  ladder: ladder,
  commit: commit,
  newSeed: newSeed
};
