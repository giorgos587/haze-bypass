/* The road.

   One lane at a time: the chicken steps, the server says clear or not,
   and the player decides whether to take what is standing on the road or
   send it one lane further. Nothing here knows what the next lane holds,
   and the board only draws what has already been answered.

   The road is built from the rules the server sends, so a difficulty
   added in server/config.js appears here with no change to this file. */

(function () {
  "use strict";

  var rules = { minBet: 10, maxBet: 2000, defaultLane: "medium", levels: [] };
  var level = null;          // the chosen difficulty, from the rules
  var round = null;          // the open crossing, as the server describes it
  var ladder = [];
  var busy = false;

  var root = null;
  var elBet = null;
  var elLevels = null;
  var elGo = null;
  var elStep = null;
  var elOut = null;
  var elCoins = null;
  var elRoad = null;
  var elScroll = null;
  var elBird = null;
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
    elSay.className = "ck-say" + (kind ? " " + kind : "");
  }

  function build() {
    if (root) { return root; }

    root = el("div", "ck");

    var head = el("div", "ck-head");
    head.appendChild(el("span", "ck-title", "Chicken"));
    elCoins = el("span", "ck-coins", "—");
    head.appendChild(elCoins);
    root.appendChild(head);

    elLevels = el("div", "ck-levels");
    root.appendChild(elLevels);

    var stage = el("div", "ck-stage");

    elScroll = el("div", "ck-scroll");
    elRoad = el("div", "ck-road");
    elScroll.appendChild(elRoad);
    stage.appendChild(elScroll);

    elMult = el("div", "ck-mult", "1.00x");
    stage.appendChild(elMult);

    root.appendChild(stage);

    var bar = el("div", "ck-bar");

    var betWrap = el("label", "ck-field");
    betWrap.appendChild(el("span", null, "Bet"));
    elBet = document.createElement("input");
    elBet.type = "number";
    elBet.min = "1";
    elBet.step = "10";
    elBet.value = "10";
    elBet.className = "ck-input";
    betWrap.appendChild(elBet);
    bar.appendChild(betWrap);

    elGo = el("button", "btn btn-primary ck-go", "Cross");
    elGo.type = "button";
    elGo.disabled = true;
    elGo.addEventListener("click", start);
    bar.appendChild(elGo);

    elStep = el("button", "btn ck-step", "Step");
    elStep.type = "button";
    elStep.disabled = true;
    elStep.addEventListener("click", step);
    bar.appendChild(elStep);

    elOut = el("button", "btn ck-out", "Cash out");
    elOut.type = "button";
    elOut.disabled = true;
    elOut.addEventListener("click", cashout);
    bar.appendChild(elOut);

    root.appendChild(bar);

    elSay = el("p", "ck-say", "");
    root.appendChild(elSay);

    elFair = el("p", "ck-fair", "");
    root.appendChild(elFair);

    return root;
  }

  /* ---------- the road ---------- */

  /* The rungs for a road, worked out the way the server works them out.
     Drawing them before a round starts is the point: the player picks a
     road by looking at what it pays. */
  function rungsFor(lv) {
    var out = [];
    var edge = typeof rules.edge === "number" ? rules.edge : 0.05;
    for (var k = 1; k <= lv.lanes; k += 1) {
      var value = Math.pow(1 / lv.survive, k) * (1 - edge);
      out.push(Math.max(1, Math.floor(value * 100) / 100));
    }
    return out;
  }

  function drawLevels() {
    elLevels.textContent = "";

    rules.levels.forEach(function (lv) {
      var chip = el("button", "ck-level" + (level && level.id === lv.id ? " on" : ""));
      chip.type = "button";
      chip.appendChild(el("strong", null, lv.label));
      chip.appendChild(el("span", null, lv.first.toFixed(2) + "x a lane"));
      chip.addEventListener("click", function () {
        if (round) { return say("finish the crossing you have open."); }
        level = lv;
        ladder = rungsFor(lv);
        drawLevels();
        drawRoad(0);
      });
      elLevels.appendChild(chip);
    });
  }

  /* The road is built once per difficulty: a verge, one slice of asphalt
     per lane with its payout painted on it, and a verge at the far side.
     The chicken is not inside a lane — it stands over the road and slides
     to the lane it has reached, which is what makes it look like walking
     rather than teleporting. */
  /* A car, built from parts rather than drawn with a letter: a body with
     the light falling on its roof, a windscreen, two lamps and four
     wheels that stick out of its sides. Tilted back in CSS, it reads as
     a thing with a top and a front rather than a flat shape.

     `hue` gives each one its own paint, so the traffic is not a column
     of identical cars. */
  function carNode(hue, kind) {
    var car = el("span", "ck-car3d" + (kind ? " " + kind : ""));
    car.style.setProperty("--car-hue", String(hue));

    car.appendChild(el("i", "ck-car-shadow"));

    var body = el("i", "ck-car-body");
    body.appendChild(el("i", "ck-car-glass"));
    body.appendChild(el("i", "ck-car-roof"));
    body.appendChild(el("i", "ck-car-lamp l"));
    body.appendChild(el("i", "ck-car-lamp r"));
    car.appendChild(body);

    ["fl", "fr", "bl", "br"].forEach(function (where) {
      car.appendChild(el("i", "ck-wheel " + where));
    });

    return car;
  }

  function drawRoad(at, hit) {
    elRoad.textContent = "";
    if (!level) { return; }

    var LANE = 62;

    elRoad.style.width = (LANE * level.lanes + 2 * 54) + "px";

    elRoad.appendChild(el("div", "ck-verge start"));

    for (var i = 1; i <= level.lanes; i += 1) {
      var lane = el("div", "ck-lane");
      lane.style.width = LANE + "px";

      if (i <= at && !(hit && i === at)) { lane.classList.add("past"); }
      if (hit && i === at) { lane.classList.add("hit"); }

      /* The lane the next step would land on. */
      if (!hit && i === at + 1) { lane.classList.add("next"); }

      /* Traffic in the lanes still ahead, each on its own clock, so the
         road looks alive rather than frozen while the player thinks.
         Nothing here decides anything: it is scenery, and it stops on the
         lane that has already been crossed. */
      if (i > at && !hit) {
        var hues = [8, 44, 196, 262, 150, 320];
        var traffic = carNode(hues[i % hues.length], "traffic");
        traffic.style.animationDuration = (2.4 + (i % 5) * 0.55).toFixed(2) + "s";
        traffic.style.animationDelay = ((i * 0.37) % 3).toFixed(2) + "s";
        lane.appendChild(traffic);
      }

      var pay = ladder[i - 1];
      lane.appendChild(el("span", "ck-x", pay ? pay.toFixed(2) + "x" : ""));

      if (hit && i === at) { lane.appendChild(carNode(355, "crash")); }

      elRoad.appendChild(lane);
    }

    var finish = el("div", "ck-verge finish");
    finish.appendChild(el("span", "ck-flag", "\uD83C\uDFC1"));
    elRoad.appendChild(finish);

    var shade = el("span", "ck-shade");
    shade.style.transform = "translateX(" + (54 + Math.max(0, at - 1) * LANE +
      (at > 0 ? LANE / 2 : -20) - 16) + "px)";
    elRoad.appendChild(shade);

    elBird = el("span", "ck-bird" + (hit ? " down" : ""), hit ? "\uD83D\uDCA5" : "\uD83D\uDC14");
    elBird.style.transform = "translateX(" + (54 + Math.max(0, at - 1) * LANE +
      (at > 0 ? LANE / 2 : -20) - 16) + "px)";
    elRoad.appendChild(elBird);

    /* Keep the bird in the middle of the window as the road scrolls past. */
    var x = 54 + Math.max(0, at - 1) * LANE;
    var wanted = Math.max(0, x - elScroll.clientWidth / 2 + LANE / 2);
    if (elScroll.scrollTo) {
      elScroll.scrollTo({ left: wanted, behavior: calmed ? "auto" : "smooth" });
    } else {
      elScroll.scrollLeft = wanted;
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
    elStep.disabled = !round;
    elOut.disabled = !round || !r || r.step === 0;

    drawRoad(r ? r.step : 0, false);
  }

  function finish(r, kept, note, kind) {
    round = null;

    root.classList.remove("won", "lost");
    root.classList.add(kept ? "won" : "lost");

    elGo.disabled = false;
    elStep.disabled = true;
    elOut.disabled = true;

    say(note, kind);

    elFair.textContent = "server seed " + r.serverSeed + " · client " +
      r.clientSeed + " · nonce " + r.nonce + " · committed as " + r.commit;
  }

  function call(path, body) {
    busy = true;
    elGo.disabled = true;
    elStep.disabled = true;
    elOut.disabled = true;

    return window.Session.api(path, { method: "POST", body: body || {} })
      .then(function (data) { busy = false; return data; })
      .catch(function (err) {
        busy = false;
        elGo.disabled = !!round;
        elStep.disabled = !round;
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

    call("/api/games/chicken/start", { bet: bet, level: level.id }).then(function (data) {
      rules = data.rules || rules;
      ladder = data.ladder || ladder;
      paintWallet(data.wallet);
      paintRound(data.round);
      say(level.label + " road, " + level.lanes + " lanes. Step when you are ready.");
    }).catch(function () { /* said above */ });
  }

  function step() {
    if (busy || !round) { return; }

    call("/api/games/chicken/step", {}).then(function (data) {
      paintWallet(data.wallet);

      if (data.lost) {
        drawRoad(data.lane, true);
        elMult.textContent = "0.00x";
        finish(data.round, false, "caught on lane " + data.lane + ".", "bad");
        return;
      }

      if (data.home) {
        drawRoad(data.lane, false);
        elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
        finish(data.round, true,
          "all the way across — " + data.payout + " " + coinWord() + ".", "good");
        return;
      }

      paintRound(data.round);
      say("");
    }).catch(function () { /* said above */ });
  }

  function cashout() {
    if (busy || !round) { return; }

    call("/api/games/chicken/cashout", {}).then(function (data) {
      paintWallet(data.wallet);
      drawRoad(data.round.step, false);
      elMult.textContent = Number(data.round.multiplier).toFixed(2) + "x";
      finish(data.round, true,
        "off the road at lane " + data.round.step + " — " +
        data.payout + " " + coinWord() + ".", "good");
    }).catch(function () { /* said above */ });
  }

  function mount(host) {
    host.textContent = "";
    host.appendChild(build());

    window.Session.api("/api/games/chicken").then(function (data) {
      rules = data.rules;
      ladder = data.ladder || [];

      var wanted = data.round ? data.round.level : rules.defaultLane;
      level = rules.levels.filter(function (lv) { return lv.id === wanted; })[0] ||
        rules.levels[0];

      if (level && (!ladder || ladder.length !== level.lanes)) { ladder = rungsFor(level); }

      elBet.value = String(rules.minBet);
      drawLevels();
      paintWallet(data.wallet);

      if (data.round) {
        paintRound(data.round);
        say("a crossing of yours was still open.");
        return;
      }

      paintRound(null);
      elGo.disabled = false;
      say("pick a road, place a bet, and take it one lane at a time.");
    }).catch(function (err) {
      say(err.message, "bad");
      elGo.disabled = true;
    });
  }

  window.Chicken = { mount: mount };
}());
