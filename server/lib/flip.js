/* The coin, as arithmetic only.

   Heads or tails, one call, nothing kept between rounds. The only thing
   worth writing down is that the coin is not tossed when the player
   guesses: it is read out of a seed that was committed to before the
   guess, exactly like every other table here, and the seed goes out with
   the result so the toss can be checked afterwards.

   A fair coin pays 2x. This one pays 2 * (1 - edge), which is where the
   house lives. */

"use strict";

const crypto = require("crypto");

function digest(serverSeed, clientSeed, nonce) {
  return crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce))
    .digest();
}

/* "heads" or "tails", from the first 48 bits. */
function toss(serverSeed, clientSeed, nonce) {
  const block = digest(serverSeed, clientSeed, nonce);
  const value = block.readUIntBE(0, 6) / Math.pow(2, 48);
  return value < 0.5 ? "heads" : "tails";
}

function payout(edge) {
  const cut = typeof edge === "number" ? edge : 0;
  return Math.floor(2 * (1 - cut) * 100) / 100;
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = { toss: toss, payout: payout, commit: commit, newSeed: newSeed };
