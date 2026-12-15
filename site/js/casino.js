/* The casino page.

   It stands on its own: the shop page no longer draws any of this, so a
   player can keep the board open in one window while the site is open in
   another. What it needs from the rest of the project is the config, the
   session helper and the mines board; everything else here is the room
   around them — who is signed in, the wallet strip, the category row and
   the cards.

   Balances come from the server on every answer it gives. Nothing on this
   page decides what a coin is worth. */

(function () {
  "use strict";

  var cfg = window.STORE_CONFIG || {};

  function byId(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) { node.className = cls; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  }

  function isSet(value) {
    return typeof value === "string" ? value.trim() !== "" : value !== undefined && value !== null;
  }

  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }

  function gate(message) {
    var node = byId("gateMsg");
    if (!node) { return; }
    node.textContent = message || "";
    node.classList.toggle("hidden", !message);
  }

  /* ---------- who is at the table ---------- */

  function renderMe(state) {
    var box = byId("meBox");
    var login = byId("loginBtn");
    if (!box || !login) { return; }

    box.textContent = "";

    if (!state || state.offline || !state.discordReady || !state.user) {
      box.classList.add("hidden");
      login.classList.toggle("hidden", !!(state && (state.offline || !state.discordReady)));
      return;
    }

    login.classList.add("hidden");

    if (state.user.avatar) {
      var img = new Image();
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.src = state.user.avatar;
      box.appendChild(img);
    }
    box.appendChild(el("span", null, state.user.username || "you"));

    var out = el("button", "linkish", "Sign out");
    out.type = "button";
    out.addEventListener("click", function () {
      window.Session.logout(function () { window.location.reload(); });
    });
    box.appendChild(out);

    box.classList.remove("hidden");
  }

  /* ---------- the wallet strip ---------- */

  function renderPurse() {
    var root = byId("purse");
    if (!root) { return; }

    var coins = cfg.coins || {};
    root.textContent = "";

    if (isSet(coins.art)) {
      var art = el("div", "purse-art");
      var img = new Image();
      img.alt = "";
      img.src = coins.art;
      img.onerror = function () { if (art.parentNode) { root.removeChild(art); } };
      art.appendChild(img);
      root.appendChild(art);
    }

    var body = el("div", "purse-body");
    if (isSet(coins.label)) { body.appendChild(el("span", "purse-k", coins.label)); }

    var value = el("strong", "purse-v", "—");
    value.id = "purseValue";
    body.appendChild(value);

    if (isSet(coins.note)) { body.appendChild(el("span", "purse-note", coins.note)); }
    root.appendChild(body);

    root.classList.remove("hidden");
  }

  function paintCoins(value) {
    var text = (value === null || value === undefined)
      ? "—"
      : Number(value).toLocaleString("en-US");

    var purse = byId("purseValue");
    if (purse) {
      var moved = purse.textContent !== text && purse.textContent !== "\u2014";

      purse.textContent = text;
      purse.setAttribute("data-coins", text);

      /* The number jumps a little when it changes, which is the whole
         feedback a win gets outside the table itself. */
      if (moved) {
        purse.classList.remove("bumped");
        void purse.offsetWidth;
        purse.classList.add("bumped");
      }
    }
  }

  /* The board tells the page when a round moved the balance. */
  window.onCoinsChanged = function (value) { paintCoins(value); };

  /* ---------- the floor ---------- */

  function renderGames(state) {
    var games = cfg.games || {};
    var list = arr(games.list);

    var catRow = byId("gameCats");
    var grid = byId("gameGrid");
    var stage = byId("gameStage");
    if (!grid || !stage) { return; }

    if (games.enabled === false || list.length === 0) {
      gate("No game is switched on in config.js.");
      return;
    }

    var cats = arr(games.categories);
    var picked = cats.length ? cats[0].id : "all";

    /* Picking a game clears the floor: the categories and the cards step
       aside and the table takes the page, with one way back. The lobby is
       not a strip above the board any more. */
    function showLobby() {
      stage.textContent = "";
      stage.classList.remove("playing");
      if (catRow) { catRow.classList.remove("hidden"); }
      grid.classList.remove("hidden");

      var all = grid.querySelectorAll(".game");
      for (var i = 0; i < all.length; i += 1) { all[i].classList.remove("on"); }

      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }

    /* Every table prints the seeds of a finished round, which is what
       makes it checkable and also a wall of hex nobody asked to read.
       They are folded away behind one word instead: the proof is still
       there, it is just not shouting. */
    function foldProof(host) {
      var lines = host.querySelectorAll('[class$="-fair"]');

      for (var i = 0; i < lines.length; i += 1) {
        (function (line) {
          line.classList.add("proof");

          var toggle = el("button", "proof-toggle", "fairness proof");
          toggle.type = "button";
          toggle.addEventListener("click", function () {
            var open = line.classList.toggle("open");
            toggle.textContent = open ? "hide proof" : "fairness proof";
          });

          line.parentNode.insertBefore(toggle, line);
        }(lines[i]));
      }
    }

    function openGame(game) {
      if (state && !state.offline && state.discordReady && !state.user) {
        stage.textContent = "";
        stage.appendChild(el("p", "mn-say", "Sign in with Discord to play."));
        return;
      }
      if (state && (state.offline || !state.discordReady)) {
        stage.textContent = "";
        stage.appendChild(el("p", "mn-say",
          "The server is not answering, so no round can be opened."));
        return;
      }

      if (catRow) { catRow.classList.add("hidden"); }
      grid.classList.add("hidden");

      stage.textContent = "";
      stage.classList.add("playing");

      var back = el("button", "back-link", "\u2190 All games");
      back.type = "button";
      back.addEventListener("click", showLobby);
      stage.appendChild(back);

      var table = el("div", "table-host");
      stage.appendChild(table);

      if (game.id === "mines" && window.Mines) { window.Mines.mount(table); return foldProof(table); }
      if (game.id === "slots" && window.Slots) { window.Slots.mount(table); return foldProof(table); }
      if (game.id === "crash" && window.Crash) { window.Crash.mount(table); return foldProof(table); }
      if (game.id === "chicken" && window.Chicken) { window.Chicken.mount(table); return foldProof(table); }
      if (game.id === "ice" && window.Ice) { window.Ice.mount(table); return foldProof(table); }
      if (game.id === "tower" && window.Tower) { window.Tower.mount(table); return foldProof(table); }
      if (game.id === "blackjack" && window.Blackjack) { window.Blackjack.mount(table); return foldProof(table); }
      if (game.id === "flip" && window.Flip) { window.Flip.mount(table); return foldProof(table); }

      table.appendChild(el("p", "mn-say", "This one is not built yet."));
    }

    function drawCards() {
      grid.textContent = "";

      list.filter(function (g) {
        return picked === "all" || !g.category || g.category === picked;
      }).forEach(function (g) {
        var card = el("button", "game");
        card.type = "button";

        var art = el("div", "game-art");
        if (!isSet(g.art)) { art.classList.add("drawn"); art.appendChild(el("span", "game-word", g.name || "")); }
        if (isSet(g.art)) {
          var img = new Image();
          img.alt = "";
          img.src = g.art;
          img.onerror = function () { if (img.parentNode) { art.removeChild(img); } };
          art.appendChild(img);
        }
        if (isSet(g.tag)) { art.appendChild(el("span", "tag", g.tag)); }
        card.appendChild(art);

        var body = el("div", "game-body");
        body.appendChild(el("div", "game-name", g.name || g.id || ""));
        if (isSet(g.lead)) { body.appendChild(el("div", "game-lead", g.lead)); }
        card.appendChild(body);

        card.addEventListener("click", function () { openGame(g); });
        grid.appendChild(card);
      });
    }

    if (catRow) {
      catRow.textContent = "";
      cats.forEach(function (c) {
        var chip = el("button", "cat" + (c.id === picked ? " on" : ""), c.label || c.id);
        chip.type = "button";
        chip.addEventListener("click", function () {
          picked = c.id;
          stage.textContent = "";
          var chips = catRow.querySelectorAll(".cat");
          for (var i = 0; i < chips.length; i += 1) { chips[i].classList.remove("on"); }
          chip.classList.add("on");
          drawCards();
        });
        catRow.appendChild(chip);
      });
    }

    drawCards();
  }

  /* ---------- boot ---------- */

  function boot() {
    document.title = ((cfg.games && cfg.games.title) || "Casino") + " — " +
      (cfg.brandText || "HAZE BYPASS");

    var title = byId("casTitle");
    if (title && cfg.games && isSet(cfg.games.title)) { title.textContent = cfg.games.title; }

    var lead = byId("casLead");
    if (lead && cfg.games && isSet(cfg.games.lead)) { lead.textContent = cfg.games.lead; }

    var note = byId("casinoNote");
    if (note && cfg.coins && isSet(cfg.coins.note)) { note.textContent = cfg.coins.note; }

    renderPurse();

    window.Session.load(function (state) {
      renderMe(state);
      paintCoins(state && state.user ? state.coins : null);

      if (state.offline) { gate("No server is answering. Start it with: node server/server.js"); }
      if (window.Redeem) { window.Redeem.mount(byId("redeem"), state); }
      renderGames(state);
    });

    document.body.classList.add("ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}());
