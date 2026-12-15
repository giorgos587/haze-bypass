/* The fruit machine, as arithmetic only.

   Three reels, one line, three of a kind pays. A win is meant to be rare:
   the weights below make it land about one spin in eighteen, and the
   payouts carry the return instead of the frequency.

   Nothing here is random by itself. A spin is read out of
   HMAC-SHA256(serverSeed, clientSeed + ":" + nonce), the same commitment
   the mines board uses, so a finished spin can be replayed by anyone
   holding the three seeds.

   `rtp` counts the machine exactly rather than estimating it: three reels
   over a handful of symbols is a small enough space to add up in full, so
   the number in the tests is the real one and not a simulation. */

"use strict";

const crypto = require("crypto");

function draws(serverSeed, clientSeed, nonce, count) {
  const out = [];
  let round = 0;

  while (out.length < count) {
    const block = crypto.createHmac("sha256", serverSeed)
      .update(String(clientSeed) + ":" + String(nonce) + (round ? ":" + round : ""))
      .digest();

    for (let at = 0; at + 4 <= block.length && out.length < count; at += 4) {
      out.push(block.readUInt32BE(at));
    }
    round += 1;
  }

  return out;
}

/* The reel as a flat list: a symbol with weight 5 sits in it five times,
   so picking one index at random already respects the weights. */
function strip(symbols) {
  const list = [];
  symbols.forEach((sym) => {
    const weight = Math.floor(sym.weight);
    if (!(weight > 0)) { throw new Error("every symbol needs a weight above zero"); }
    for (let i = 0; i < weight; i += 1) { list.push(sym.id); }
  });
  if (list.length === 0) { throw new Error("the reel is empty"); }
  return list;
}

/* One spin: three ids, left to right. */
function spin(symbols, reels, serverSeed, clientSeed, nonce) {
  const list = strip(symbols);
  const count = Math.floor(reels);
  if (!(count >= 1 && count <= 6)) { throw new Error("reels must be between 1 and 6"); }

  return draws(serverSeed, clientSeed, nonce, count)
    .map((value) => list[value % list.length]);
}

/* What a line is worth. Only every reel showing the same symbol pays, and
   the multiplier is that symbol's own. Anything else is zero, which is
   most spins. */
function payout(symbols, line) {
  if (!line || line.length === 0) { return 0; }

  const first = line[0];
  for (let i = 1; i < line.length; i += 1) {
    if (line[i] !== first) { return 0; }
  }

  const sym = symbols.filter((s) => s.id === first)[0];
  return sym ? Number(sym.pay) || 0 : 0;
}

/* The exact return of the machine, counted over every combination the
   reels can show. Returns the share of a stake paid back on average. */
function rtp(symbols, reels) {
  const list = strip(symbols);
  const total = list.length;
  const count = Math.floor(reels);

  let paid = 0;
  symbols.forEach((sym) => {
    const chance = Math.pow(sym.weight / total, count);
    paid += chance * (Number(sym.pay) || 0);
  });

  return paid;
}

/* How often any win lands at all, which is the number a player feels. */
function hitRate(symbols, reels) {
  const list = strip(symbols);
  const total = list.length;
  const count = Math.floor(reels);

  let chance = 0;
  symbols.forEach((sym) => { chance += Math.pow(sym.weight / total, count); });
  return chance;
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  spin: spin,
  payout: payout,
  rtp: rtp,
  hitRate: hitRate,
  commit: commit,
  newSeed: newSeed
};
