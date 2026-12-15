/* The fruit machine.

   Three reels, one line, and one call to the server for each spin. The
   reels roll here for the look of it; what they stop on is whatever the
   server already decided, so the animation can never disagree with the
   result.

   The paytable is drawn from the rules the server sends, not written out
   twice: change a payout in server/config.js and the table under the
   reels changes with it. */

(function () {
  "use strict";

  var rules = { reels: 3, minBet: 10, maxBet: 2000, symbols: [] };

  var root = null;
  var elBet = null;
  var elSpin = null;
  var elCoins = null;
  var elReels = null;
  var elSay = null;
  var elFair = null;
  var elTable = null;

  var busy = false;
  var rolling = null;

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
    elSay.className = "sl-say" + (kind ? " " + kind : "");
  }

  function faceOf(id) {
    for (var i = 0; i < rules.symbols.length; i += 1) {
      if (rules.symbols[i].id === id) { return rules.symbols[i].face; }
    }
    return "?";
  }

  function build() {
    if (root) { return root; }

    root = el("div", "sl");

    var head = el("div", "sl-head");
    head.appendChild(el("span", "sl-title", "Fruits"));
    elCoins = el("span", "sl-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    elReels = el("div", "sl-reels");
    root.appendChild(elReels);

    var bar = el("div", "sl-bar");

    var betWrap = el("label", "sl-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "sl-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elSpin = el("button", "btn btn-primary sl-go", "Spin");
    elSpin.type = "button";
    elSpin.disabled = true;
    elSpin.addEventListener("click", spin);
    bar.appendChild(elSpin);

    root.appendChild(bar);

    elSay = el("p", "sl-say", "");
    root.appendChild(elSay);

    elTable = el("div", "sl-table");
    root.appendChild(elTable);

    elFair = el("p", "sl-fair", "");
    root.appendChild(elFair);

    return root;
  }

  function drawReels(line) {
    elReels.textContent = "";
    elReels.style.gridTemplateColumns = "repeat(" + rules.reels + ", 1fr)";

    for (var i = 0; i < rules.reels; i += 1) {
      var cell = el("div", "sl-reel");
      cell.textContent = line && line[i] ? faceOf(line[i]) : faceOf(rules.symbols.length
        ? rules.symbols[i % rules.symbols.length].id
        : "");
      elReels.appendChild(cell);
    }
  }

  function drawTable() {
    elTable.textContent = "";

    rules.symbols.slice().sort(function (a, b) { return b.pay - a.pay; }).forEach(function (sym) {
      var row = el("div", "sl-pay");
      row.appendChild(el("span", "sl-pay-face", sym.face + sym.face + sym.face));
      row.appendChild(el("span", "sl-pay-x", sym.pay + "x"));
      elTable.appendChild(row);
    });
  }

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  /* The reels flicker while the answer is in the air. They are stopped by
     the result, never by a timer on its own, so nothing is shown that the
     server has not already said. */
  function startRolling() {
    var cells = elReels.querySelectorAll(".sl-reel");
    var ids = rules.symbols.map(function (s) { return s.id; });
    if (ids.length === 0) { return; }

    rolling = window.setInterval(function () {
      for (var i = 0; i < cells.length; i += 1) {
        cells[i].textContent = faceOf(ids[Math.floor(Math.random() * ids.length)]);
        cells[i].classList.add("spin");
      }
    }, 90);
  }

  function stopRolling(line) {
    if (rolling) { window.clearInterval(rolling); rolling = null; }

    var cells = elReels.querySelectorAll(".sl-reel");
    for (var i = 0; i < cells.length; i += 1) {
      cells[i].classList.remove("spin", "hit");
      cells[i].textContent = faceOf(line[i]);
    }
  }

  function markWin() {
    var cells = elReels.querySelectorAll(".sl-reel");
    for (var i = 0; i < cells.length; i += 1) { cells[i].classList.add("hit"); }
  }

  function spin() {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    busy = true;
    elSpin.disabled = true;
    say("");
    elFair.textContent = "";
    startRolling();

    window.Session.api("/api/games/slots/spin", {
      method: "POST",
      body: { bet: bet }
    }).then(function (data) {
      busy = false;
      elSpin.disabled = false;
      stopRolling(data.line);
      paintWallet(data.wallet);

      if (data.payout > 0) {
        markWin();
        say(data.multiplier + "x — " + data.payout + " " + coinWord() + ".", "good");
      } else {
        say("no line.");
      }

      elFair.textContent = "server seed " + data.serverSeed +
        " · client " + data.clientSeed + " · nonce " + data.nonce +
        " · committed as " + data.commit;
    }).catch(function (err) {
      busy = false;
      elSpin.disabled = false;
      if (rolling) { window.clearInterval(rolling); rolling = null; }
      drawReels(null);
      say(err.message, "bad");
    });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/slots").then(function (data) {
      rules = data.rules;
      elBet.value = String(rules.minBet);
      drawReels(null);
      drawTable();
      paintWallet(data.wallet);
      elSpin.disabled = false;
      say("three of a kind pays. a line lands about one spin in " +
        Math.round(1 / rules.hitRate) + ".");
    }).catch(function (err) {
      say(err.message, "bad");
      elSpin.disabled = true;
    });
  }

  window.Slots = { mount: mount };
}());
