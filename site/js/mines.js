/* The mines board.

   Every rule lives on the server: this file draws what the server says and
   sends three things back — a bet, a mine count, a tile. It never knows
   where a mine is until the round is over and the server reveals the
   board, so reading this page tells a player nothing the game meant to
   keep.

   The panel is built once, the first time it is opened, and reused. */

(function () {
  "use strict";

  /* The board the server is running. Until it answers there is nothing to
     draw, so these are only what the last answer said. */
  var rules = { tiles: 16, cols: 4, minMines: 2, maxMines: 12, defaultMines: 3 };

  /* Null until the player picks for themselves; until then the server's
     own default is what the box shows, whatever this file guessed before
     the first answer came back. */
  var chosenMines = null;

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

  /* The two faces a tile can wear. A picture is named in the config; with
     none named, or one that fails to load, the board falls back to the
     marks it drew before, so a missing file costs a look and not a game. */
  function tileArt(kind) {
    var games = window.STORE_CONFIG && window.STORE_CONFIG.games;
    var set = games && games.tiles ? games.tiles : null;
    return set && typeof set[kind] === "string" && set[kind] !== "" ? set[kind] : "";
  }

  function face(cell, kind, mark) {
    cell.textContent = "";

    var src = tileArt(kind);
    if (!src) { cell.textContent = mark; return; }

    var img = new Image();
    img.alt = "";
    img.className = "mn-face";
    img.src = src;
    img.onerror = function () { cell.textContent = mark; };
    cell.appendChild(img);
  }

  var calmed = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* The turn a tile makes as it opens. The class is taken off again so a
     tile can turn more than once in a round. */
  function turn(cell, delay) {
    if (calmed) { return; }
    window.setTimeout(function () {
      cell.classList.add("turn");
      window.setTimeout(function () { cell.classList.remove("turn"); }, 360);
    }, delay || 0);
  }

  /* The multiplier counts up to its new value instead of jumping, which
     is the whole difference between a number and a win. */
  var shown = 1;
  var counting = null;

  function count(to) {
    if (!elMult) { return; }
    if (counting) { window.cancelAnimationFrame(counting); counting = null; }

    if (calmed) {
      shown = to;
      elMult.textContent = to.toFixed(2) + "x";
      return;
    }

    var from = shown;
    var span = to - from;
    var started = 0;

    function step(now) {
      if (!started) { started = now; }
      var k = Math.min(1, (now - started) / 320);
      var eased = 1 - Math.pow(1 - k, 3);
      shown = from + span * eased;
      elMult.textContent = shown.toFixed(2) + "x";
      if (k < 1) { counting = window.requestAnimationFrame(step); }
      else { shown = to; counting = null; }
    }

    counting = window.requestAnimationFrame(step);
  }

  function bumpCoins() {
    if (!elCoins || calmed) { return; }
    elCoins.classList.add("bump");
    window.setTimeout(function () { elCoins.classList.remove("bump"); }, 700);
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
    elMines.addEventListener("change", function () { chosenMines = Number(elMines.value); });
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
    root.appendChild(elGrid);

    elSay = el("p", "mn-say", "");
    root.appendChild(elSay);

    elFair = el("p", "mn-fair", "");
    root.appendChild(elFair);

    return root;
  }

  /* The grid and the mine picker are built from what the server runs, so
     changing the board in server/config.js changes the page with it. */
  function applyRules(next) {
    if (next) { rules = next; }

    elGrid.textContent = "";
    elGrid.style.gridTemplateColumns = "repeat(" + rules.cols + ", minmax(0, 1fr))";
    elGrid.style.maxWidth = (rules.cols * 86) + "px";

    for (var i = 0; i < rules.tiles; i += 1) {
      var cell = el("button", "mn-cell");
      cell.type = "button";
      cell.setAttribute("data-tile", String(i));
      cell.disabled = true;
      cell.addEventListener("click", onCell);
      elGrid.appendChild(cell);
    }

    var chosen = chosenMines || rules.defaultMines;
    if (chosen < rules.minMines || chosen > rules.maxMines) { chosen = rules.defaultMines; }
    elMines.textContent = "";
    for (var m = rules.minMines; m <= rules.maxMines; m += 1) {
      var opt = document.createElement("option");
      opt.value = String(m);
      opt.textContent = m + " of " + rules.tiles;
      if (m === chosen) { opt.selected = true; }
      elMines.appendChild(opt);
    }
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

  var lastCoins = null;

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    if (lastCoins !== null && w.coins !== lastCoins) { bumpCoins(); }
    lastCoins = w.coins;
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRound(r) {
    round = r && r.open ? r : null;

    if (!r) {
      shown = 1;
      elMult.textContent = "1.00x";
      elNext.textContent = "";
      root.classList.remove("won", "lost");
      return;
    }

    root.classList.remove("won", "lost");
    count(Number(r.multiplier));
    elNext.textContent = r.next ? "next " + Number(r.next).toFixed(2) + "x" : "last tile";

    (r.picks || []).forEach(function (t) {
      var cell = elGrid.querySelector('[data-tile="' + t + '"]');
      if (cell) { cell.className = "mn-cell safe"; face(cell, "safe", "◆"); }
    });

    elStart.disabled = !!round;
    elCash.disabled = !round || (r.picks || []).length === 0;
    armBoard(!!round);
  }

  /* The board the server reveals when a round ends: mines shown, the seed
     printed so the player can check the layout themselves. */
  function reveal(r, hitTile) {
    var step = 0;

    (r.mines || []).forEach(function (t) {
      var cell = elGrid.querySelector('[data-tile="' + t + '"]');
      if (!cell) { return; }

      var wait = t === hitTile ? 0 : 90 + (step += 1) * 70;

      window.setTimeout(function () {
        cell.className = "mn-cell bomb" + (t === hitTile ? " hit" : "");
        face(cell, "mine", "✹");
        turn(cell, 0);
      }, calmed ? 0 : wait);
    });

    if (hitTile !== null && hitTile !== undefined && !calmed) {
      elGrid.classList.add("boom");
      window.setTimeout(function () { elGrid.classList.remove("boom"); }, 380);
    }

    root.classList.add(hitTile === null || hitTile === undefined ? "won" : "lost");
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
      if (data.rules) { applyRules(data.rules); }
      paintWallet(data.wallet);
      paintRound(data.round);
      say(data.round.mineCount + " mines under " + data.round.tiles + " tiles. Open one.");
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
      if (cell) {
        cell.className = "mn-cell safe";
        face(cell, "safe", "◆");
        cell.disabled = true;
        turn(cell, 0);
      }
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
    applyRules(null);

    window.Session.api("/api/games/mines").then(function (data) {
      applyRules(data.rules);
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
