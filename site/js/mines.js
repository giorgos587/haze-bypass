/* The mines board.

   Every rule lives on the server: this file draws what the server says and
   sends three things back — a bet, a mine count, a tile. It never knows
   where a mine is until the round is over and the server reveals the
   board, so reading this page tells a player nothing the game meant to
   keep.

   The panel is built once, the first time it is opened, and reused. */

(function () {
  "use strict";

  var TILES = 25;

  var root = null;
  var elBet = null;
  var elMines = null;
  var elStart = null;
  var elCash = null;
  var elGrid = null;
  var elCoins = null;
  var elMult = null;
  var elNext = null;
  var elSay = null;
  var elFair = null;

  var round = null;       // the open round, as the server describes it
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
    elSay.className = "mn-say" + (kind ? " " + kind : "");
  }

  function build() {
    if (root) { return root; }

    root = el("div", "mn");

    var head = el("div", "mn-head");
    head.appendChild(el("span", "mn-title", "Mines"));
    elCoins = el("span", "mn-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    var bar = el("div", "mn-bar");

    var betWrap = el("label", "mn-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "50";
    elBet.className = "mn-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    var mineWrap = el("label", "mn-field");
    mineWrap.appendChild(el("span", null, "Mines"));
    elMines = document.createElement("select");
    elMines.className = "mn-input";
    for (var m = 1; m <= 24; m += 1) {
      var opt = document.createElement("option");
      opt.value = String(m);
      opt.textContent = String(m);
      if (m === 3) { opt.selected = true; }
      elMines.appendChild(opt);
    }
    mineWrap.appendChild(elMines);
    bar.appendChild(mineWrap);

    elStart = el("button", "btn btn-primary mn-go", "Start");
    elStart.type = "button";
    elStart.addEventListener("click", start);
    bar.appendChild(elStart);

    elCash = el("button", "btn mn-cash", "Cash out");
    elCash.type = "button";
    elCash.disabled = true;
    elCash.addEventListener("click", cashout);
    bar.appendChild(elCash);

    root.appendChild(bar);

    var meter = el("div", "mn-meter");
    elMult = el("span", "mn-mult", "1.00x");
    elNext = el("span", "mn-next", "");
    meter.appendChild(elMult);
    meter.appendChild(elNext);
    root.appendChild(meter);

    elGrid = el("div", "mn-grid");
    for (var i = 0; i < TILES; i += 1) {
      var cell = el("button", "mn-cell");
      cell.type = "button";
      cell.setAttribute("data-tile", String(i));
      cell.disabled = true;
      cell.addEventListener("click", onCell);
      elGrid.appendChild(cell);
    }
    root.appendChild(elGrid);

    elSay = el("p", "mn-say", "");
    root.appendChild(elSay);

    elFair = el("p", "mn-fair", "");
    root.appendChild(elFair);

    return root;
  }

  function cells() {
    return elGrid ? elGrid.querySelectorAll(".mn-cell") : [];
  }

  function resetBoard() {
    var list = cells();
    for (var i = 0; i < list.length; i += 1) {
      list[i].className = "mn-cell";
      list[i].textContent = "";
      list[i].disabled = true;
    }
  }

  function armBoard(open) {
    var list = cells();
    for (var i = 0; i < list.length; i += 1) {
      var taken = list[i].classList.contains("safe") || list[i].classList.contains("bomb");
      list[i].disabled = !open || taken;
    }
  }

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRound(r) {
    round = r && r.open ? r : null;

    if (!r) {
      elMult.textContent = "1.00x";
      elNext.textContent = "";
      return;
    }

    elMult.textContent = Number(r.multiplier).toFixed(2) + "x";
    elNext.textContent = r.next ? "next " + Number(r.next).toFixed(2) + "x" : "last tile";

    (r.picks || []).forEach(function (t) {
      var cell = elGrid.querySelector('[data-tile="' + t + '"]');
      if (cell) { cell.className = "mn-cell safe"; cell.textContent = "◆"; }
    });

    elStart.disabled = !!round;
    elCash.disabled = !round || (r.picks || []).length === 0;
    armBoard(!!round);
  }

  /* The board the server reveals when a round ends: mines shown, the seed
     printed so the player can check the layout themselves. */
  function reveal(r, hitTile) {
    (r.mines || []).forEach(function (t) {
      var cell = elGrid.querySelector('[data-tile="' + t + '"]');
      if (!cell) { return; }
      cell.className = "mn-cell bomb" + (t === hitTile ? " hit" : "");
      cell.textContent = "✹";
    });
    armBoard(false);
    elStart.disabled = false;
    elCash.disabled = true;
    round = null;

    elFair.textContent = "server seed " + r.serverSeed +
      " · client " + r.clientSeed + " · nonce " + r.nonce +
      " · committed as " + r.commit;
  }

  function call(path, body) {
    busy = true;
    elStart.disabled = true;
    elCash.disabled = true;

    return window.Session.api(path, body ? { method: "POST", body: body } : {})
      .then(function (data) { busy = false; return data; })
      .catch(function (err) {
        busy = false;
        elStart.disabled = !!round;
        elCash.disabled = !round;
        say(err.message, "bad");
        throw err;
      });
  }

  function start() {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    resetBoard();
    elFair.textContent = "";
    say("");

    call("/api/games/mines/start", {
      bet: bet,
      mines: Math.floor(Number(elMines.value))
    }).then(function (data) {
      paintWallet(data.wallet);
      paintRound(data.round);
      say(data.round.mineCount + " mines down. Open a tile.");
    }).catch(function () { /* said above */ });
  }

  function onCell(e) {
    if (busy || !round) { return; }
    var tile = Number(e.currentTarget.getAttribute("data-tile"));

    call("/api/games/mines/pick", { tile: tile }).then(function (data) {
      paintWallet(data.wallet);

      if (data.lost) {
        reveal(data.round, data.tile);
        say("mine. the round is over.", "bad");
        return;
      }

      if (data.cleared) {
        reveal(data.round, null);
        say("board cleared — " + data.payout + " " + coinWord() + " paid.", "good");
        return;
      }

      var cell = elGrid.querySelector('[data-tile="' + data.tile + '"]');
      if (cell) { cell.className = "mn-cell safe"; cell.textContent = "◆"; cell.disabled = true; }
      paintRound(data.round);
      say("");
    }).catch(function () { /* said above */ });
  }

  function cashout() {
    if (busy || !round) { return; }

    call("/api/games/mines/cashout", {}).then(function (data) {
      paintWallet(data.wallet);
      reveal(data.round, null);
      say("cashed out — " + data.payout + " " + coinWord() + ".", "good");
    }).catch(function () { /* said above */ });
  }

  /* Opened from the games grid. The server is asked what it has, so a
     round left open by a closed tab comes back exactly as it was. */
  function mount(host) {
    host.textContent = "";
    host.appendChild(build());
    resetBoard();

    window.Session.api("/api/games/mines").then(function (data) {
      paintWallet(data.wallet);
      if (data.round) {
        paintRound(data.round);
        say("a round of yours was still open.");
      } else {
        paintRound(null);
        elStart.disabled = false;
        say("");
      }
    }).catch(function (err) {
      say(err.message, "bad");
      elStart.disabled = true;
    });
  }

  window.Mines = { mount: mount };
}());
