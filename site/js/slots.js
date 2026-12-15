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

  var calmed = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Each reel is a window over a strip of symbols. Standing still the
     strip holds one cell; a spin fills it with the symbols that roll past
     and the one it lands on, then slides the strip up to it. The landing
     symbol is the server's answer, so the roll can never show one thing
     and pay another. */
  function drawReels(line) {
    elReels.textContent = "";
    elReels.style.gridTemplateColumns = "repeat(" + rules.reels + ", minmax(0, 1fr))";

    for (var i = 0; i < rules.reels; i += 1) {
      var reel = el("div", "sl-reel");
      var strip = el("div", "sl-strip");

      var id = line && line[i]
        ? line[i]
        : (rules.symbols.length ? rules.symbols[i % rules.symbols.length].id : "");

      strip.appendChild(cellFor(id));
      reel.appendChild(strip);
      elReels.appendChild(reel);
    }

    sizeCells();
  }

  function cellFor(id) {
    var cell = el("div", "sl-cell", faceOf(id));
    return cell;
  }

  /* Every cell is exactly one reel tall, so sliding the strip by whole
     cells always lands a symbol in the window. */
  function sizeCells() {
    var reels = elReels.querySelectorAll(".sl-reel");
    for (var i = 0; i < reels.length; i += 1) {
      var h = reels[i].clientHeight;
      var cells = reels[i].querySelectorAll(".sl-cell");
      for (var k = 0; k < cells.length; k += 1) {
        cells[k].style.height = h + "px";
        cells[k].style.fontSize = Math.round(h * 0.52) + "px";
      }
    }
  }

  function randomId() {
    var ids = rules.symbols.map(function (sym) { return sym.id; });
    return ids[Math.floor(Math.random() * ids.length)];
  }

  /* Rolls every reel and settles them left to right. Returns when the
     last one has stopped. */
  function roll(line, done) {
    var reels = elReels.querySelectorAll(".sl-reel");

    if (calmed || reels.length === 0) {
      drawReels(line);
      return done();
    }

    var spread = 14;          // symbols that pass before the landing one
    var left = reels.length;

    for (var i = 0; i < reels.length; i += 1) {
      (function (reel, index) {
        var strip = reel.querySelector(".sl-strip");
        strip.textContent = "";

        for (var k = 0; k < spread; k += 1) { strip.appendChild(cellFor(randomId())); }
        strip.appendChild(cellFor(line[index]));

        var h = reel.clientHeight;
        var cells = strip.querySelectorAll(".sl-cell");
        for (var c = 0; c < cells.length; c += 1) {
          cells[c].style.height = h + "px";
          cells[c].style.fontSize = Math.round(h * 0.52) + "px";
        }

        strip.style.transition = "none";
        strip.style.transform = "translateY(0)";
        reel.classList.add("spin");

        /* Reading the height forces the browser to take the jump above
           before the slide below, or the two collapse into one. */
        void strip.offsetHeight;

        var seconds = 0.85 + index * 0.22;
        strip.style.transition = "transform " + seconds + "s cubic-bezier(0.13, 0.72, 0.19, 1)";
        strip.style.transform = "translateY(-" + (spread * h) + "px)";

        window.setTimeout(function () {
          reel.classList.remove("spin");
          strip.style.transition = "none";
          strip.style.transform = "translateY(0)";
          strip.textContent = "";
          var only = cellFor(line[index]);
          only.style.height = h + "px";
          only.style.fontSize = Math.round(h * 0.52) + "px";
          strip.appendChild(only);

          left -= 1;
          if (left === 0) { done(); }
        }, seconds * 1000 + 40);
      }(reels[i], i));
    }
  }

  function drawTable() {
    elTable.textContent = "";

    rules.symbols.slice().sort(function (a, b) { return b.pay - a.pay; }).forEach(function (sym) {
      var row = el("div", "sl-pay");
      row.setAttribute("data-sym", sym.id);
      row.appendChild(el("span", "sl-pay-face", sym.face + sym.face + sym.face));
      row.appendChild(el("span", "sl-pay-x", sym.pay + "x"));
      elTable.appendChild(row);
    });
  }

  var lastCoins = null;

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    if (lastCoins !== null && w.coins !== lastCoins) { bumpCoins(); }
    lastCoins = w.coins;
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function clearWin() {
    var reels = elReels.querySelectorAll(".sl-reel");
    for (var i = 0; i < reels.length; i += 1) { reels[i].classList.remove("hit"); }

    var rows = elTable.querySelectorAll(".sl-pay");
    for (var k = 0; k < rows.length; k += 1) { rows[k].classList.remove("lit"); }
  }

  function markWin(line) {
    var reels = elReels.querySelectorAll(".sl-reel");
    for (var i = 0; i < reels.length; i += 1) {
      (function (reel, index) {
        window.setTimeout(function () { reel.classList.add("hit"); }, calmed ? 0 : index * 90);
      }(reels[i], i));
    }

    var rows = elTable.querySelectorAll('[data-sym="' + line[0] + '"]');
    for (var k = 0; k < rows.length; k += 1) { rows[k].classList.add("lit"); }
  }

  function bumpCoins() {
    if (!elCoins || calmed) { return; }
    elCoins.classList.add("bump");
    window.setTimeout(function () { elCoins.classList.remove("bump"); }, 700);
  }

  function spin() {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    busy = true;
    elSpin.disabled = true;
    say("");
    elFair.textContent = "";
    clearWin();

    window.Session.api("/api/games/slots/spin", {
      method: "POST",
      body: { bet: bet }
    }).then(function (data) {
      roll(data.line, function () {
        busy = false;
        elSpin.disabled = false;
        paintWallet(data.wallet);

        if (data.payout > 0) {
          markWin(data.line);
          say(data.multiplier + "x — " + data.payout + " " + coinWord() + ".", "good");
        } else {
          say("no line.");
        }

        elFair.textContent = "server seed " + data.serverSeed +
          " · client " + data.clientSeed + " · nonce " + data.nonce +
          " · committed as " + data.commit;
      });
    }).catch(function (err) {
      busy = false;
      elSpin.disabled = false;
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
