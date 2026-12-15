/* The tower.

   Nine floors, bottom to top. Each floor shows its tiles; one pick a
   floor, and a skull ends the climb. The ladder down the side is what
   the climb is worth, floor by floor, and it is worked out the way the
   server works it out so the player can read it before they bet.

   The floors are drawn from the committed seed before the first pick.
   Nothing here knows which tile is which until the server answers. */

(function () {
  "use strict";

  var rules = { floors: 9, defaultLevel: "medium", edge: 0.05, levels: [] };
  var level = null;
  var round = null;
  var ladder = [];
  var busy = false;

  var root = null;
  var elBet = null;
  var elLevels = null;
  var elGo = null;
  var elOut = null;
  var elCoins = null;
  var elFloors = null;
  var elMult = null;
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
    elSay.className = "tw-say" + (kind ? " " + kind : "");
  }

  function rungsFor(lv) {
    var out = [];
    var edge = typeof rules.edge === "number" ? rules.edge : 0.05;
    for (var k = 1; k <= rules.floors; k += 1) {
      var value = Math.pow(lv.tiles / (lv.tiles - lv.skulls), k) * (1 - edge);
      out.push(Math.max(1, Math.floor(value * 100) / 100));
    }
    return out;
  }

  function build() {
    if (root) { return root; }

    root = el("div", "tw");

    var head = el("div", "tw-head");
    head.appendChild(el("span", "tw-title", "Dragon tower"));
    elCoins = el("span", "tw-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    elLevels = el("div", "tw-levels");
    root.appendChild(elLevels);

    var stage = el("div", "tw-stage");
    elFloors = el("div", "tw-floors");
    stage.appendChild(elFloors);
    elMult = el("div", "tw-mult", "1.00x");
    stage.appendChild(elMult);
    root.appendChild(stage);

    var bar = el("div", "tw-bar");

    var betWrap = el("label", "tw-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "tw-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elGo = el("button", "btn btn-primary tw-go", "Climb");
    elGo.type = "button";
    elGo.disabled = true;
    elGo.addEventListener("click", start);
    bar.appendChild(elGo);

    elOut = el("button", "btn tw-out", "Cash out");
    elOut.type = "button";
    elOut.disabled = true;
    elOut.addEventListener("click", cashout);
    bar.appendChild(elOut);

    root.appendChild(bar);

    elSay = el("p", "tw-say", "");
    root.appendChild(elSay);

    elFair = el("p", "tw-fair", "");
    root.appendChild(elFair);

    return root;
  }

  function drawLevels() {
    elLevels.textContent = "";

    rules.levels.forEach(function (lv) {
      var chip = el("button", "tw-level" + (level && level.id === lv.id ? " on" : ""));
      chip.type = "button";
      chip.appendChild(el("strong", null, lv.label));
      chip.appendChild(el("span", null, lv.tiles + " tiles, " + lv.skulls +
        (lv.skulls === 1 ? " skull" : " skulls")));
      chip.addEventListener("click", function () {
        if (round) { return say("finish the climb you have open."); }
        level = lv;
        ladder = rungsFor(lv);
        drawLevels();
        drawTower();
      });
      elLevels.appendChild(chip);
    });
  }

  /* Floors are drawn top first, so the climb reads upward on screen. */
  function drawTower(open) {
    elFloors.textContent = "";
    if (!level) { return; }

    var climbed = open ? open.climbed : (round ? round.climbed : 0);
    var picks = (open && open.picks) || (round && round.picks) || [];

    for (var floor = rules.floors; floor >= 1; floor -= 1) {
      var row = el("div", "tw-floor");

      var taken = null;
      for (var i = 0; i < picks.length; i += 1) {
        if (picks[i].floor === floor) { taken = picks[i]; }
      }

      if (floor === climbed + 1 && round) { row.classList.add("here"); }
      if (floor <= climbed) { row.classList.add("done"); }

      for (var tile = 0; tile < level.tiles; tile += 1) {
        var cell = el("button", "tw-tile");
        cell.type = "button";
        cell.setAttribute("data-tile", String(tile));

        if (taken) {
          var wasSafe = taken.row ? taken.row.indexOf(tile) !== -1 : false;
          cell.disabled = true;
          if (tile === taken.tile) {
            cell.classList.add(taken.safe ? "egg" : "skull");
            cell.textContent = taken.safe ? "🥚" : "💀";
          } else if (taken.row) {
            cell.classList.add("shown");
            cell.textContent = wasSafe ? "🥚" : "💀";
          }
        } else if (round && floor === climbed + 1) {
          cell.addEventListener("click", onTile);
        } else {
          cell.disabled = true;
        }

        row.appendChild(cell);
      }

      var rung = el("span", "tw-rung", (ladder[floor - 1] || 1).toFixed(2) + "x");
      if (floor <= climbed) { rung.classList.add("paid"); }
      row.appendChild(rung);

      elFloors.appendChild(row);
    }
  }

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRound(r) {
    round = r && r.open ? r : null;

    elMult.textContent = (r ? Number(r.multiplier) : 1).toFixed(2) + "x";
    elGo.disabled = !!round;
    elOut.disabled = !round || !r || r.climbed === 0;

    drawTower(r);
  }

  function finish(r, kept, note, kind) {
    round = null;

    root.classList.remove("won", "lost");
    root.classList.add(kept ? "won" : "lost");

    elGo.disabled = false;
    elOut.disabled = true;

    drawTower(r);
    say(note, kind);

    elFair.textContent = "server seed " + r.serverSeed + " · client " +
      r.clientSeed + " · nonce " + r.nonce + " · committed as " + r.commit;
  }

  function call(path, body) {
    busy = true;
    elGo.disabled = true;
    elOut.disabled = true;

    return window.Session.api(path, { method: "POST", body: body || {} })
      .then(function (data) { busy = false; return data; })
      .catch(function (err) {
        busy = false;
        elGo.disabled = !!round;
        elOut.disabled = !round;
        say(err.message, "bad");
        throw err;
      });
  }

  function start() {
    if (busy || !level) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    root.classList.remove("won", "lost");
    elFair.textContent = "";

    call("/api/games/tower/start", { bet: bet, level: level.id }).then(function (data) {
      rules = data.rules || rules;
      ladder = data.ladder || ladder;
      paintWallet(data.wallet);
      paintRound(data.round);
      say(level.label + ": " + level.tiles + " tiles a floor, " + level.skulls +
        " of them a skull.");
    }).catch(function () { /* said above */ });
  }

  function onTile(e) {
    if (busy || !round) { return; }
    var tile = Number(e.currentTarget.getAttribute("data-tile"));

    call("/api/games/tower/pick", { tile: tile }).then(function (data) {
      paintWallet(data.wallet);

      if (data.lost) {
        elMult.textContent = "0.00x";
        finish(data.round, false, "skull on floor " + data.floor + ".", "bad");
        return;
      }

      if (data.top) {
        elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
        finish(data.round, true, "top of the tower — " + data.payout + " " +
          coinWord() + ".", "good");
        return;
      }

      paintRound(data.round);
      say("");
    }).catch(function () { /* said above */ });
  }

  function cashout() {
    if (busy || !round) { return; }

    call("/api/games/tower/cashout", {}).then(function (data) {
      paintWallet(data.wallet);
      elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
      finish(data.round, true, "down at floor " + data.round.climbed + " — " +
        data.payout + " " + coinWord() + ".", "good");
    }).catch(function () { /* said above */ });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/tower").then(function (data) {
      rules = data.rules;
      ladder = data.ladder || [];

      var wanted = data.round ? data.round.level : rules.defaultLevel;
      level = rules.levels.filter(function (lv) { return lv.id === wanted; })[0] ||
        rules.levels[0];
      if (!ladder.length) { ladder = rungsFor(level); }

      elBet.value = String(rules.minBet);
      drawLevels();
      paintWallet(data.wallet);

      if (data.round) {
        paintRound(data.round);
        say("a climb of yours was still open.");
        return;
      }

      paintRound(null);
      elGo.disabled = false;
      say("pick a difficulty and climb. one tile a floor.");
    }).catch(function (err) {
      say(err.message, "bad");
      elGo.disabled = true;
    });
  }

  window.Tower = { mount: mount };
}());
