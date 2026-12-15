/* Blackjack, as arithmetic only: a shoe, a hand's value, and the
   dealer's one rule.

   The shoe is shuffled from the committed seed before a card is dealt,
   so the order of every card in the round is fixed in advance and can be
   replayed from the seed afterwards. Nothing in here chooses a card
   after seeing a bet.

   What the table plays: six decks, dealer stands on all seventeens,
   blackjack pays 3:2, doubling allowed on the first two cards. No
   splitting and no insurance — they are not written, rather than written
   badly, and the client says so. */

"use strict";

const crypto = require("crypto");

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["S", "H", "D", "C"];

function freshShoe(decks) {
  const cards = [];
  for (let d = 0; d < decks; d += 1) {
    SUITS.forEach((suit) => {
      RANKS.forEach((rank) => { cards.push(rank + suit); });
    });
  }
  return cards;
}

/* A shuffle driven entirely by the seed: same three seeds, same shoe. */
function shuffle(cards, serverSeed, clientSeed, nonce) {
  const out = cards.slice();

  let block = crypto.createHmac("sha256", serverSeed)
    .update(String(clientSeed) + ":" + String(nonce))
    .digest();
  let at = 0;
  let round = 0;

  function next() {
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
  }

  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = next() % (i + 1);
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }

  return out;
}

function rankOf(card) { return card.slice(0, card.length - 1); }

/* The value of a hand, with aces counted as eleven while that fits. */
function score(hand) {
  let total = 0;
  let aces = 0;

  hand.forEach((card) => {
    const rank = rankOf(card);
    if (rank === "A") { aces += 1; total += 11; }
    else if (rank === "K" || rank === "Q" || rank === "J" || rank === "10") { total += 10; }
    else { total += Number(rank); }
  });

  while (total > 21 && aces > 0) { total -= 10; aces -= 1; }

  return { total: total, soft: aces > 0 };
}

function isBlackjack(hand) {
  return hand.length === 2 && score(hand).total === 21;
}

/* The dealer has no choices: draw to sixteen, stand on seventeen, soft
   or not. */
function playDealer(hand, shoe, at) {
  const cards = hand.slice();
  let next = at;

  while (score(cards).total < 17) {
    cards.push(shoe[next]);
    next += 1;
  }

  return { hand: cards, at: next };
}

/* What the round pays, as a multiple of the stake that was put up. */
function settle(player, dealer, stake) {
  const mine = score(player).total;
  const theirs = score(dealer).total;

  if (mine > 21) { return { result: "bust", pays: 0 }; }

  if (isBlackjack(player) && !isBlackjack(dealer)) {
    return { result: "blackjack", pays: Math.floor(stake * 2.5) };
  }
  if (isBlackjack(dealer) && !isBlackjack(player)) { return { result: "lost", pays: 0 }; }
  if (isBlackjack(dealer) && isBlackjack(player)) { return { result: "push", pays: stake }; }

  if (theirs > 21) { return { result: "won", pays: stake * 2 }; }
  if (mine > theirs) { return { result: "won", pays: stake * 2 }; }
  if (mine < theirs) { return { result: "lost", pays: 0 }; }
  return { result: "push", pays: stake };
}

function commit(serverSeed) {
  return crypto.createHash("sha256").update(serverSeed).digest("hex");
}

function newSeed() {
  return crypto.randomBytes(32).toString("hex");
}

module.exports = {
  freshShoe: freshShoe,
  shuffle: shuffle,
  score: score,
  isBlackjack: isBlackjack,
  playDealer: playDealer,
  settle: settle,
  commit: commit,
  newSeed: newSeed
};
