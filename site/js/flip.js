/* The coin.

   Two buttons and a result. The toss is the server's, read from a seed
   it committed to before the call was made; the spin here is only the
   time it takes to say so. */

(function () {
  "use strict";

  var rules = { minBet: 10, maxBet: 2000, pays: 1.92 };
  var busy = false;

  var root = null;
  var elBet = null;
  var elCoin = null;
  var elHeads = null;
  var elTails = null;
  var elCoins = null;
  var elSay = null;
  var elFair = null;
  var elRun = null;

  var calmed = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var history = [];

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
    elSay.className = "fl-say" + (kind ? " " + kind : "");
  }

  function build() {
    if (root) { return root; }

    root = el("div", "fl");

    var head = el("div", "fl-head");
    head.appendChild(el("span", "fl-title", "Coin flip"));
    elCoins = el("span", "fl-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    var stage = el("div", "fl-stage");
    elCoin = el("div", "fl-coin");
    elCoin.appendChild(el("span", "fl-face heads", "H"));
    elCoin.appendChild(el("span", "fl-face tails", "T"));
    stage.appendChild(elCoin);
    root.appendChild(stage);

    var bar = el("div", "fl-bar");

    var betWrap = el("label", "fl-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "fl-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elHeads = el("button", "btn btn-primary fl-call", "Heads");
    elHeads.type = "button";
    elHeads.addEventListener("click", function () { toss("heads"); });
    bar.appendChild(elHeads);

    elTails = el("button", "btn fl-call", "Tails");
    elTails.type = "button";
    elTails.addEventListener("click", function () { toss("tails"); });
    bar.appendChild(elTails);

    root.appendChild(bar);

    elSay = el("p", "fl-say", "");
    root.appendChild(elSay);

    elRun = el("div", "fl-run");
    root.appendChild(elRun);

    elFair = el("p", "fl-fair", "");
    root.appendChild(elFair);

    return root;
  }

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRun() {
    elRun.textContent = "";
    history.slice(-12).forEach(function (h) {
      elRun.appendChild(el("span", "fl-pip " + (h.won ? "win" : "lose"),
        h.landed === "heads" ? "H" : "T"));
    });
  }

  function land(side, won) {
    elCoin.classList.remove("spin", "won", "lost");
    void elCoin.offsetWidth;

    elCoin.classList.add(side === "heads" ? "show-heads" : "show-tails");
    elCoin.classList.remove(side === "heads" ? "show-tails" : "show-heads");
    elCoin.classList.add(won ? "won" : "lost");
  }

  function toss(call) {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    busy = true;
    elHeads.disabled = true;
    elTails.disabled = true;
    say("");
    elFair.textContent = "";
    elCoin.classList.remove("won", "lost");
    if (!calmed) { elCoin.classList.add("spin"); }

    window.Session.api("/api/games/flip/toss", {
      method: "POST",
      body: { bet: bet, call: call }
    }).then(function (data) {
      var show = function () {
        busy = false;
        elHeads.disabled = false;
        elTails.disabled = false;

        land(data.landed, data.won);
        paintWallet(data.wallet);

        history.push({ landed: data.landed, won: data.won });
        paintRun();

        say(data.landed + (data.won
          ? " — " + data.payout + " " + coinWord() + "."
          : " — not this time."), data.won ? "good" : "bad");

        elFair.textContent = "server seed " + data.serverSeed + " · client " +
          data.clientSeed + " · nonce " + data.nonce + " · committed as " + data.commit;
      };

      if (calmed) { show(); } else { window.setTimeout(show, 700); }
    }).catch(function (err) {
      busy = false;
      elHeads.disabled = false;
      elTails.disabled = false;
      elCoin.classList.remove("spin");
      say(err.message, "bad");
    });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/flip").then(function (data) {
      rules = data.rules;
      elBet.value = String(rules.minBet);
      paintWallet(data.wallet);
      say("heads or tails. a right call pays " + rules.pays + "x.");
    }).catch(function (err) {
      say(err.message, "bad");
      elHeads.disabled = true;
      elTails.disabled = true;
    });
  }

  window.Flip = { mount: mount };
}());
