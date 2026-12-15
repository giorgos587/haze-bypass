/* The card table.

   Deal, then hit, stand or double. The dealer's hole card stays face
   down until the hand is over, because the server does not send it
   before then — not because this file hides it.

   What the table plays is printed under it: six decks, dealer stands on
   every seventeen, blackjack pays 3:2, double on the first two cards.
   No splitting and no insurance; they are not written, and saying so is
   cheaper than a half-built version of either. */

(function () {
  "use strict";

  var rules = { minBet: 10, maxBet: 2000, decks: 6 };
  var round = null;
  var busy = false;

  var root = null;
  var elBet = null;
  var elDeal = null;
  var elHit = null;
  var elStand = null;
  var elDouble = null;
  var elCoins = null;
  var elDealer = null;
  var elPlayer = null;
  var elSay = null;
  var elFair = null;

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  }

  function coinWord() {
    var c = window.STORE_CONFIG && window.STORE_CONFIG.coins;
    return (c && c.short) || "HC";
  }

  function say(message, kind) {
    if (!elSay) { return; }
    elSay.textContent = message || "";
    elSay.className = "bj-say" + (kind ? " " + kind : "");
  }

  function build() {
    if (root) { return root; }

    root = el("div", "bj");

    var head = el("div", "bj-head");
    head.appendChild(el("span", "bj-title", "Blackjack"));
    elCoins = el("span", "bj-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    var felt = el("div", "bj-felt");

    var dealerSide = el("div", "bj-side");
    dealerSide.appendChild(el("span", "bj-who", "Dealer"));
    elDealer = el("div", "bj-hand");
    dealerSide.appendChild(elDealer);
    felt.appendChild(dealerSide);

    var playerSide = el("div", "bj-side");
    playerSide.appendChild(el("span", "bj-who", "You"));
    elPlayer = el("div", "bj-hand");
    playerSide.appendChild(elPlayer);
    felt.appendChild(playerSide);

    root.appendChild(felt);

    var bar = el("div", "bj-bar");

    var betWrap = el("label", "bj-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "bj-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elDeal = el("button", "btn btn-primary bj-go", "Deal");
    elDeal.type = "button";
    elDeal.disabled = true;
    elDeal.addEventListener("click", deal);
    bar.appendChild(elDeal);

    elHit = el("button", "btn bj-act", "Hit");
    elHit.type = "button";
    elHit.disabled = true;
    elHit.addEventListener("click", function () { act("hit"); });
    bar.appendChild(elHit);

    elStand = el("button", "btn bj-act", "Stand");
    elStand.type = "button";
    elStand.disabled = true;
    elStand.addEventListener("click", function () { act("stand"); });
    bar.appendChild(elStand);

    elDouble = el("button", "btn bj-act", "Double");
    elDouble.type = "button";
    elDouble.disabled = true;
    elDouble.addEventListener("click", function () { act("double"); });
    bar.appendChild(elDouble);

    root.appendChild(bar);

    elSay = el("p", "bj-say", "");
    root.appendChild(elSay);

    root.appendChild(el("p", "bj-rules",
      "Six decks · dealer stands on all 17s · blackjack pays 3:2 · " +
      "double on the first two cards · no split, no insurance"));

    elFair = el("p", "bj-fair", "");
    root.appendChild(elFair);

    return root;
  }

  /* ---------- the cards ---------- */

  function cardNode(card, hidden) {
    var node = el("span", "bj-card");

    if (hidden || !card) {
      node.classList.add("back");
      return node;
    }

    var rank = card.slice(0, card.length - 1);
    var suit = card.slice(-1);
    var pips = { S: "♠", H: "♥", D: "♦", C: "♣" };

    if (suit === "H" || suit === "D") { node.classList.add("red"); }

    node.appendChild(el("b", null, rank));
    node.appendChild(el("i", null, pips[suit] || suit));
    return node;
  }

  function paintHands(r, done) {
    elDealer.textContent = "";
    elPlayer.textContent = "";

    (r.dealer || []).forEach(function (card) { elDealer.appendChild(cardNode(card, false)); });
    if (!done) { elDealer.appendChild(cardNode(null, true)); }

    (r.player || []).forEach(function (card) { elPlayer.appendChild(cardNode(card, false)); });

    elDealer.appendChild(el("span", "bj-score", String(r.dealerScore)));
    elPlayer.appendChild(el("span", "bj-score", String(r.playerScore)));
  }

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRound(r) {
    round = r && r.open ? r : null;

    paintHands(r, !r.open);

    elDeal.disabled = !!round;
    elHit.disabled = !round;
    elStand.disabled = !round;
    elDouble.disabled = !round || !r.canDouble;
  }

  function finish(data) {
    round = null;

    var r = data.round;
    paintHands(r, true);

    root.classList.remove("won", "lost", "push");

    var words = {
      blackjack: "blackjack — ",
      won: "you win — ",
      push: "push — ",
      lost: "dealer takes it.",
      bust: "bust."
    };

    var kind = (data.result === "lost" || data.result === "bust") ? "bad"
      : (data.result === "push" ? "" : "good");

    root.classList.add(kind === "good" ? "won" : (data.result === "push" ? "push" : "lost"));

    var note = words[data.result] || data.result;
    if (data.payout > 0) { note += data.payout + " " + coinWord() + "."; }
    say(note, kind);

    elDeal.disabled = false;
    elHit.disabled = true;
    elStand.disabled = true;
    elDouble.disabled = true;

    elFair.textContent = "server seed " + r.serverSeed + " · client " +
      r.clientSeed + " · nonce " + r.nonce + " · committed as " + r.commit;
  }

  function call(path, body) {
    busy = true;
    elDeal.disabled = true;
    elHit.disabled = true;
    elStand.disabled = true;
    elDouble.disabled = true;

    return window.Session.api(path, { method: "POST", body: body || {} })
      .then(function (data) { busy = false; return data; })
      .catch(function (err) {
        busy = false;
        elDeal.disabled = !!round;
        elHit.disabled = !round;
        elStand.disabled = !round;
        say(err.message, "bad");
        throw err;
      });
  }

  function deal() {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    root.classList.remove("won", "lost", "push");
    elFair.textContent = "";
    say("");

    call("/api/games/blackjack/deal", { bet: bet }).then(function (data) {
      rules = data.rules || rules;
      paintWallet(data.wallet);

      if (data.done) { return finish(data); }

      paintRound(data.round);
      say("hit, stand, or double.");
    }).catch(function () { /* said above */ });
  }

  function act(what) {
    if (busy || !round) { return; }

    call("/api/games/blackjack/" + what, {}).then(function (data) {
      paintWallet(data.wallet);
      if (data.done) { return finish(data); }
      paintRound(data.round);
      say("");
    }).catch(function () { /* said above */ });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/blackjack").then(function (data) {
      rules = data.rules;
      elBet.value = String(rules.minBet);
      paintWallet(data.wallet);

      if (data.round) {
        paintRound(data.round);
        say("a hand of yours was still open.");
        return;
      }

      elDeal.disabled = false;
      say("place a bet and deal.");
    }).catch(function (err) {
      say(err.message, "bad");
      elDeal.disabled = true;
    });
  }

  window.Blackjack = { mount: mount };
}());
