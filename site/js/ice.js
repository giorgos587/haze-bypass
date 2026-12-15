/* Ice fishing.

   Twelve holes cut in the ice. Each one you pull is either a fish, which
   multiplies what is on the line, or the pike, which takes it. Stop when
   you like.

   Which hole the player clicks is theirs to choose and changes nothing:
   the lake was drawn from the seed before the first line went in, and the
   server reads it in the order the holes are pulled. This file draws what
   came out and never guesses what is left. */

(function () {
  "use strict";

  var rules = { minBet: 10, maxBet: 2000, holes: 12, trapChance: 0.25, fish: [] };
  var round = null;
  var busy = false;

  var root = null;
  var elBet = null;
  var elGo = null;
  var elOut = null;
  var elCoins = null;
  var elIce = null;
  var elMult = null;
  var elSay = null;
  var elFair = null;

  var calmed = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
    elSay.className = "ic-say" + (kind ? " " + kind : "");
  }

  function build() {
    if (root) { return root; }

    root = el("div", "ic");

    var head = el("div", "ic-head");
    head.appendChild(el("span", "ic-title", "Ice fishing"));
    elCoins = el("span", "ic-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    var stage = el("div", "ic-stage");
    elIce = el("div", "ic-field");
    stage.appendChild(elIce);
    elMult = el("div", "ic-mult", "1.00x");
    stage.appendChild(elMult);
    root.appendChild(stage);

    var bar = el("div", "ic-bar");

    var betWrap = el("label", "ic-field-wrap");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "ic-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elGo = el("button", "btn btn-primary ic-go", "Cut the ice");
    elGo.type = "button";
    elGo.disabled = true;
    elGo.addEventListener("click", start);
    bar.appendChild(elGo);

    elOut = el("button", "btn ic-out", "Cash out");
    elOut.type = "button";
    elOut.disabled = true;
    elOut.addEventListener("click", cashout);
    bar.appendChild(elOut);

    root.appendChild(bar);

    elSay = el("p", "ic-say", "");
    root.appendChild(elSay);

    var table = el("div", "ic-table");
    root.appendChild(table);
    root.fishTable = table;

    elFair = el("p", "ic-fair", "");
    root.appendChild(elFair);

    return root;
  }

  function drawTable() {
    var table = root.fishTable;
    table.textContent = "";

    rules.fish.slice().sort(function (a, b) { return b.size - a.size; }).forEach(function (f) {
      var row = el("div", "ic-fish");
      row.appendChild(el("span", "ic-fish-face", f.face));
      row.appendChild(el("span", "ic-fish-x", "×" + f.size.toFixed(2)));
      table.appendChild(row);
    });

    var pike = el("div", "ic-fish pike");
    pike.appendChild(el("span", "ic-fish-face", "🦈"));
    pike.appendChild(el("span", "ic-fish-x", Math.round(rules.trapChance * 100) + "% of holes"));
    table.appendChild(pike);
  }

  /* ---------- the ice ---------- */

  function drawIce(open) {
    elIce.textContent = "";

    var pulled = (round && round.pulled) || (open && open.pulled) || [];
    var caught = (round && round.caught) || (open && open.caught) || [];

    for (var i = 1; i <= rules.holes; i += 1) {
      var hole = el("button", "ic-hole");
      hole.type = "button";
      hole.setAttribute("data-hole", String(i));

      var at = pulled.indexOf(i);
      if (at !== -1) {
        var what = caught[at];
        hole.classList.add("open");
        hole.disabled = true;

        if (what && what.trap) {
          hole.classList.add("pike");
          hole.appendChild(el("span", "ic-catch", "🦈"));
        } else if (what) {
          hole.classList.add("fish");
          hole.appendChild(el("span", "ic-catch", what.face || "🐟"));
          hole.appendChild(el("span", "ic-size", "×" + Number(what.size).toFixed(2)));
        }
      } else {
        hole.disabled = !round;
        hole.addEventListener("click", onHole);
      }

      elIce.appendChild(hole);
    }
  }

  /* ---------- rounds ---------- */

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function paintRound(r) {
    round = r && r.open ? r : null;

    elMult.textContent = (r ? Number(r.multiplier) : 1).toFixed(2) + "x";
    elGo.disabled = !!round;
    elOut.disabled = !round || !r || r.pulled.length === 0;

    drawIce(r);
  }

  function finish(r, kept, note, kind) {
    round = null;

    root.classList.remove("won", "lost");
    root.classList.add(kept ? "won" : "lost");

    elGo.disabled = false;
    elOut.disabled = true;

    drawIce(r);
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
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    root.classList.remove("won", "lost");
    elFair.textContent = "";

    call("/api/games/ice/start", { bet: bet }).then(function (data) {
      rules = data.rules || rules;
      paintWallet(data.wallet);
      paintRound(data.round);
      say("pick a hole. the pike is in one in four of them.");
    }).catch(function () { /* said above */ });
  }

  function onHole(e) {
    if (busy || !round) { return; }
    var hole = Number(e.currentTarget.getAttribute("data-hole"));

    call("/api/games/ice/pull", { hole: hole }).then(function (data) {
      paintWallet(data.wallet);

      if (data.lost) {
        elMult.textContent = "0.00x";
        finish(data.round, false, "the pike had it.", "bad");
        return;
      }

      if (data.cleared) {
        elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
        finish(data.round, true,
          "every hole pulled — " + data.payout + " " + coinWord() + ".", "good");
        return;
      }

      paintRound(data.round);
      say("");
    }).catch(function () { /* said above */ });
  }

  function cashout() {
    if (busy || !round) { return; }

    call("/api/games/ice/cashout", {}).then(function (data) {
      paintWallet(data.wallet);
      elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
      finish(data.round, true,
        "line in — " + data.payout + " " + coinWord() + ".", "good");
    }).catch(function () { /* said above */ });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/ice").then(function (data) {
      rules = data.rules;
      elBet.value = String(rules.minBet);
      drawTable();
      paintWallet(data.wallet);

      if (data.round) {
        paintRound(data.round);
        say("a line of yours was still out.");
        return;
      }

      paintRound(null);
      elGo.disabled = false;
      say("cut the ice, then pull one hole at a time.");
    }).catch(function (err) {
      say(err.message, "bad");
      elGo.disabled = true;
    });
  }

  window.Ice = { mount: mount, calmed: calmed };
}());
