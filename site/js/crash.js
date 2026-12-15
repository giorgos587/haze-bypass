/* The climbing game.

   The curve on the screen is drawn from the same formula the server
   settles by, started from the server's own clock reading, so the number
   under the aeroplane is what a cash out at that instant would pay — give
   or take the trip back to the server, which is the player's risk and is
   the game.

   Nothing here knows where the round busts. The server keeps that until
   the round is over, then hands it over with the seed. */

(function () {
  "use strict";

  var rules = { minBet: 10, maxBet: 2000, doubleEvery: 10, edge: 0.03 };

  var root = null;
  var elBet = null;
  var elGo = null;
  var elOut = null;
  var elCoins = null;
  var elMult = null;
  var elSay = null;
  var elFair = null;
  var elSky = null;
  var elPath = null;
  var elJet = null;

  var round = null;       // the open round, as the server described it
  var skew = 0;           // server clock minus ours, in ms
  var frame = null;
  var watch = null;        // the poll that asks whether it is still up
  var busy = false;

  var calmed = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var SVG = "http://www.w3.org/2000/svg";

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  }

  function svg(tag, attrs) {
    var node = document.createElementNS(SVG, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function coinWord() {
    var c = window.STORE_CONFIG && window.STORE_CONFIG.coins;
    return (c && c.short) || "HC";
  }

  function say(message, kind) {
    if (!elSay) { return; }
    elSay.textContent = message || "";
    elSay.className = "cr-say" + (kind ? " " + kind : "");
  }

  function multiplierAt(ms) {
    if (!(ms > 0)) { return 1; }
    var value = Math.pow(2, ms / (rules.doubleEvery * 1000));
    return Math.floor(value * 100) / 100;
  }

  function build() {
    if (root) { return root; }

    root = el("div", "cr");

    var head = el("div", "cr-head");
    head.appendChild(el("span", "cr-title", "Jet"));
    elCoins = el("span", "cr-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    elSky = svg("svg", {
      "class": "cr-sky",
      viewBox: "0 0 600 260",
      preserveAspectRatio: "none"
    });

    var defs = svg("defs", {});
    var grad = svg("linearGradient", { id: "crFill", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(svg("stop", { offset: "0", "stop-color": "#8b5cf6", "stop-opacity": "0.35" }));
    grad.appendChild(svg("stop", { offset: "1", "stop-color": "#8b5cf6", "stop-opacity": "0" }));
    defs.appendChild(grad);
    elSky.appendChild(defs);

    /* The grid behind the curve, so the climb has something to climb
       against. */
    var i;
    for (i = 1; i < 5; i += 1) {
      elSky.appendChild(svg("line", {
        "class": "cr-rule",
        x1: "0", x2: "600",
        y1: String(i * 52), y2: String(i * 52)
      }));
    }

    elPath = svg("path", { "class": "cr-line", d: "M0,260" });
    elSky.appendChild(elPath);

    var fill = svg("path", { "class": "cr-fill", d: "M0,260", fill: "url(#crFill)" });
    elSky.insertBefore(fill, elPath);
    elSky.fillPath = fill;

    /* The sky, the aeroplane and the number share one frame, so the two
       that are placed by percentage are placed against the sky and not
       against the whole panel. */
    var stage = el("div", "cr-stage");
    stage.appendChild(elSky);

    elJet = el("span", "cr-jet", "✈");
    stage.appendChild(elJet);

    elMult = el("div", "cr-mult", "1.00x");
    stage.appendChild(elMult);

    root.appendChild(stage);

    var bar = el("div", "cr-bar");

    var betWrap = el("label", "cr-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "cr-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elGo = el("button", "btn btn-primary cr-go", "Take off");
    elGo.type = "button";
    elGo.disabled = true;
    elGo.addEventListener("click", start);
    bar.appendChild(elGo);

    elOut = el("button", "btn cr-out", "Cash out");
    elOut.type = "button";
    elOut.disabled = true;
    elOut.addEventListener("click", cashout);
    bar.appendChild(elOut);

    root.appendChild(bar);

    elSay = el("p", "cr-say", "");
    root.appendChild(elSay);

    elFair = el("p", "cr-fair", "");
    root.appendChild(elFair);

    return root;
  }

  /* ---------- the curve ---------- */

  function plot(seconds, multiplier) {
    var spanX = Math.max(10, seconds * 1.35);
    var spanY = Math.max(2, multiplier * 1.25);

    var points = [];
    var steps = 36;
    for (var i = 0; i <= steps; i += 1) {
      var t = seconds * (i / steps);
      var m = multiplierAt(t * 1000);
      var x = (t / spanX) * 600;
      var y = 260 - ((m - 1) / (spanY - 1)) * 250;
      points.push(x.toFixed(1) + "," + Math.max(4, y).toFixed(1));
    }

    elPath.setAttribute("d", "M" + points.join(" L"));
    elSky.fillPath.setAttribute("d",
      "M0,260 L" + points.join(" L") + " L" + (points.length ? points[points.length - 1].split(",")[0] : 0) + ",260 Z");

    var last = points[points.length - 1].split(",");
    elJet.style.left = "calc(" + (Number(last[0]) / 600 * 100) + "% - 10px)";
    elJet.style.top = "calc(" + (Number(last[1]) / 260 * 100) + "% - 10px)";
  }

  function tick() {
    if (!round) { return; }

    var ms = Date.now() + skew - round.startedAt;
    var m = multiplierAt(ms);

    elMult.textContent = m.toFixed(2) + "x";
    plot(ms / 1000, m);

    frame = window.requestAnimationFrame(tick);
  }

  /* While a round is up the browser asks the server, twice a second,
     whether it still is. The browser is never told where the bust is, so
     without this the curve would keep climbing past a round that has
     already ended and only stop when the player clicked. */
  function startWatch() {
    stopWatch();
    watch = window.setInterval(function () {
      if (!round || busy) { return; }

      /* A tab in the background is not being watched by anybody, so it
         stops asking: the round is settled by the server either way, and
         the answer is waiting when the tab comes back. */
      if (document.hidden) { return; }

      window.Session.api("/api/games/crash").then(function (data) {
        if (!round) { return; }
        if (data.busted) {
          stopWatch();
          land(data.busted, false);
          say("gone at " + data.busted.bustAt.toFixed(2) + "x.", "bad");
        }
      }).catch(function () { /* a missed poll is not worth a message */ });
    }, 1000);
  }

  function stopWatch() {
    if (watch) { window.clearInterval(watch); watch = null; }
  }

  function fly(open) {
    if (frame) { window.cancelAnimationFrame(frame); frame = null; }
    if (open) { startWatch(); } else { stopWatch(); }
    root.classList.toggle("flying", !!open);
    if (open && !calmed) { frame = window.requestAnimationFrame(tick); }
    if (open && calmed) { tick(); }
  }

  /* ---------- rounds ---------- */

  function paintWallet(w) {
    if (!w || !elCoins) { return; }
    elCoins.textContent = w.coins + " " + (w.short || coinWord());
    if (window.onCoinsChanged) { window.onCoinsChanged(w.coins); }
  }

  function showSeeds(r) {
    elFair.textContent = "busted at " + r.bustAt.toFixed(2) + "x · server seed " +
      r.serverSeed + " · client " + r.clientSeed + " · nonce " + r.nonce +
      " · committed as " + r.commit;
  }

  function land(r, kept) {
    round = null;
    fly(false);

    root.classList.remove("won", "lost");
    root.classList.add(kept ? "won" : "lost");

    elMult.textContent = r.bustAt.toFixed(2) + "x";
    plot(r.lasted / 1000, r.bustAt);

    elGo.disabled = false;
    elOut.disabled = true;
    showSeeds(r);
  }

  function start() {
    if (busy) { return; }

    var bet = Math.floor(Number(elBet.value));
    if (!isFinite(bet) || bet <= 0) { return say("write a bet first", "bad"); }

    busy = true;
    elGo.disabled = true;
    say("");
    elFair.textContent = "";
    root.classList.remove("won", "lost");

    window.Session.api("/api/games/crash/start", {
      method: "POST",
      body: { bet: bet }
    }).then(function (data) {
      busy = false;
      rules = data.rules || rules;
      skew = data.now - Date.now();
      round = data.round;
      paintWallet(data.wallet);
      elOut.disabled = false;
      say("in the air — take it before it goes.");
      fly(true);
    }).catch(function (err) {
      busy = false;
      elGo.disabled = false;
      say(err.message, "bad");
    });
  }

  function cashout() {
    if (busy || !round) { return; }

    busy = true;
    elOut.disabled = true;

    window.Session.api("/api/games/crash/cashout", {
      method: "POST",
      body: {}
    }).then(function (data) {
      busy = false;
      paintWallet(data.wallet);

      if (data.lost) {
        land(data.round, false);
        say("gone before you took it.", "bad");
        return;
      }

      land(data.round, true);
      elMult.textContent = data.cashedAt.toFixed(2) + "x";
      say("out at " + data.cashedAt.toFixed(2) + "x — " + data.payout + " " + coinWord() + ".", "good");
    }).catch(function (err) {
      busy = false;
      elOut.disabled = false;
      say(err.message, "bad");
    });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());
    plot(0, 1);

    window.Session.api("/api/games/crash").then(function (data) {
      rules = data.rules || rules;
      skew = data.now - Date.now();
      elBet.value = String(rules.minBet);
      paintWallet(data.wallet);

      if (data.busted) {
        land(data.busted, false);
        say("the round you left behind busted at " + data.busted.bustAt.toFixed(2) + "x.", "bad");
        return;
      }

      if (data.round) {
        round = data.round;
        elGo.disabled = true;
        elOut.disabled = false;
        say("your round is still in the air.");
        fly(true);
        return;
      }

      elGo.disabled = false;
      say("it doubles every " + rules.doubleEvery + " seconds. take it before it goes.");
    }).catch(function (err) {
      say(err.message, "bad");
      elGo.disabled = true;
    });
  }

  window.Crash = { mount: mount };
}());
