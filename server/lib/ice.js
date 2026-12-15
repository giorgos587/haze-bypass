/* Ice fishing, as arithmetic only.

   Every hole in the ice holds one of two things: a fish, which multiplies
   what is already on the line, or a pike, which takes the lot. The player
   keeps dropping the line until they stop and take what is hanging on it.

   The shape of the game is one step repeated, so its arithmetic is one
   line:

       expected value of a step = (1 - trap) * average fish

   Set those two so the product is (1 - edge) and the return is the same
   whether a player pulls once or twelve times. The test prints both
   numbers off the config rather than taking anyone's word for them.

   Each hole is drawn from HMAC-SHA256(serverSeed, clientSeed:nonce:hole),
   so the whole lake exists before the first line goes in and can be
   replayed from the seed once the round is over. */

"use strict";

const crypto = require("crypto");

/* Two independent draws per hole from one digest: the first decides pike
   or fish, the second picks which fish. */
function digest(serverSeed, clientSeed, nonce, hole) {
  return crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce) + ":hole:" + String(hole))
    .digest();
}

function floatAt(block, offset) {
  return block.readUIntBE(offset, 6) / Math.pow(2, 48);
}

function pickFish(fish, draw) {
  let total = 0;
  fish.forEach((f) => { total += f.weight; });

  let at = draw * total;
  for (let i = 0; i < fish.length; i += 1) {
    at -= fish[i].weight;
    if (at <= 0) { return fish[i]; }
  }
  return fish[fish.length - 1];
}

/* What hole number `hole` holds. */
function open(serverSeed, clientSeed, nonce, hole, trapChance, fish) {
  const block = digest(serverSeed, clientSeed, nonce, hole);

  if (floatAt(block, 0) < trapChance) { return { trap: true }; }

  const caught = pickFish(fish, floatAt(block, 6));
  return { trap: false, size: caught.size, id: caught.id, face: caught.face };
}

/* The whole lake, for the reveal at the end. */
function lake(serverSeed, clientSeed, nonce, holes, trapChance, fish) {
  const out = [];
  for (let hole = 1; hole <= holes; hole += 1) {
    out.push(open(serverSeed, clientSeed, nonce, hole, trapChance, fish));
  }
  return out;
}

/* The average fish, and what a step is worth with the pike counted in.
   `stepValue` below 1 is the house edge, in one number. */
function averageFish(fish) {
  let weight = 0;
  let value = 0;
  fish.forEach((f) => { weight += f.weight; value += f.weight * f.size; });
  return weight > 0 ? value / weight : 0;
}

function stepValue(trapChance, fish) {
  return (1 - trapChance) * averageFish(fish);
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  open: open,
  lake: lake,
  averageFish: averageFish,
  stepValue: stepValue,
  commit: commit,
  newSeed: newSeed
};
