/* Renders the storefront from window.STORE_CONFIG.

   Rule for this file: nothing about the configuration is ever printed where
   a visitor can read it. An unset value hides its element and writes one
   line to the browser console instead. */

(function () {
  "use strict";

  var cfg = window.STORE_CONFIG;

  function warn(msg) {
    if (window.console && window.console.warn) {
      window.console.warn("[store] " + msg);
    }
  }

  if (!cfg) {
    warn("config.js did not load — window.STORE_CONFIG is undefined.");
    return;
  }

  /* ---------- helpers ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = String(text); }
    return n;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function set(id, fn) {
    var node = byId(id);
    if (node) { fn(node); }
  }

  function hide(id) {
    var node = byId(id);
    if (node) { node.classList.add("hidden"); }
  }

  function show(id) {
    var node = byId(id);
    if (node) { node.classList.remove("hidden"); }
  }

  function isSet(v) {
    return typeof v === "string" && v.trim().length > 0;
  }

  function isHttp(v) {
    return isSet(v) && /^https?:\/\//i.test(v.trim());
  }

  function arr(v) {
    return Array.isArray(v) ? v : [];
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  var holiday = cfg.holiday || {};
  var brand = cfg.brand || {};

  function primaryLink() {
    if (isHttp(cfg.support)) { return cfg.support.trim(); }
    if (isHttp(cfg.discord)) { return cfg.discord.trim(); }
    return "";
  }

  /* Every call to action. With no link the element is removed from the page
     rather than left on it saying something is missing. */
  function wireLinks() {
    var href = primaryLink();
    ["navDiscord", "heroDiscord", "ctaDiscord", "footDiscord"].forEach(function (id) {
      var node = byId(id);
      if (!node) { return; }
      if (href) {
        node.href = href;
      } else {
        node.parentNode.removeChild(node);
      }
    });
    if (!href) { warn("discord and support are both empty — every buy link was removed."); }
  }

  /* ---------- holiday ---------- */

  var snowStop = null;

  function applyHoliday() {
    if (holiday.enabled !== true) { return; }
    document.documentElement.classList.add("holiday");

    if (holiday.snow !== false && window.Snow) {
      snowStop = window.Snow.init(byId("snow"), holiday.snowDensity);
    }

    if (holiday.lights !== false) { hangLights(); }
    if (holiday.drift !== false) { show("drift"); }
    if (holiday.frost !== false) { show("frostLayer"); }
    if (holiday.baubles !== false) { hangBaubles(); }
    if (holiday.tree !== false) { plantTree(); }

    if (holiday.caps !== false) {
      document.documentElement.classList.add("caps");
    }
  }

  /* Five baubles on strings of different lengths, spread across the top. */
  function hangBaubles() {
    var strip = byId("baubles");
    if (!strip) { return; }

    var spots = [
      { left: 13, drop: 34, colour: "#e05c5c" },
      { left: 29, drop: 58, colour: "#e8c46a" },
      { left: 52, drop: 26, colour: "#6fd3a0" },
      { left: 71, drop: 48, colour: "#6fb3e8" },
      { left: 88, drop: 36, colour: "#8b5cf6" }
    ];

    strip.textContent = "";

    spots.forEach(function (spot, i) {
      var string = el("b");
      string.style.left = spot.left + "%";
      string.style.height = spot.drop + "px";
      string.style.setProperty("--bauble", spot.colour);
      string.style.animationDelay = (i * 0.45).toFixed(2) + "s";
      strip.appendChild(string);
    });

    show("baubles");
  }

  /* The tree: three layers, a trunk, a star, and four lights on it. */
  function plantTree() {
    var root = byId("tree");
    if (!root) { return; }

    root.textContent = "";

    var star = el("s", null, "★");
    root.appendChild(star);

    for (var i = 0; i < 3; i++) { root.appendChild(el("i")); }
    root.appendChild(el("u"));

    var dots = [
      { left: 44, top: 26, colour: "#e8c46a" },
      { left: 33, top: 50, colour: "#e05c5c" },
      { left: 58, top: 58, colour: "#6fb3e8" },
      { left: 46, top: 76, colour: "#6fd3a0" }
    ];

    dots.forEach(function (dot, i) {
      var light = el("em");
      light.style.left = dot.left + "%";
      light.style.top = dot.top + "%";
      light.style.background = dot.colour;
      light.style.boxShadow = "0 0 7px " + dot.colour;
      light.style.animationDelay = (i * 0.37).toFixed(2) + "s";
      root.appendChild(light);
    });

    show("tree");
  }

  /* The garland. Bulbs are placed evenly across the strip and each one is
     given its own colour and its own offset in the blink, so the row never
     pulses as a single block. */
  function hangLights() {
    var strip = byId("lights");
    if (!strip) { return; }

    var colours = ["#e05c5c", "#6fd3a0", "#8b5cf6", "#e8c46a", "#6fb3e8"];
    var count = Math.max(10, Math.min(42, Math.round(window.innerWidth / 46)));

    strip.textContent = "";

    for (var i = 0; i < count; i++) {
      var bulb = el("i");
      var colour = colours[i % colours.length];
      bulb.style.left = ((i + 0.5) / count * 100).toFixed(3) + "%";
      bulb.style.background = colour;
      bulb.style.boxShadow = "0 0 7px " + colour;
      bulb.style.animationDelay = ((i % 7) * 0.31).toFixed(2) + "s";
      strip.appendChild(bulb);
    }

    show("lights");
  }

  function renderCountdown() {
    var node = byId("countdown");
    if (!node) { return; }

    if (holiday.enabled !== true || !isSet(holiday.countdownTo)) {
      node.classList.add("hidden");
      return;
    }

    var target = new Date(holiday.countdownTo).getTime();
    if (isNaN(target)) {
      node.classList.add("hidden");
      warn("holiday.countdownTo is not a date the browser understands.");
      return;
    }

    var label = isSet(holiday.countdownLabel) ? holiday.countdownLabel : "";
    var timer = 0;

    function tick() {
      var ms = target - Date.now();

      if (ms <= 0) {
        node.classList.add("hidden");
        if (timer) { window.clearInterval(timer); }
        return;
      }

      var total = Math.floor(ms / 1000);
      var days = Math.floor(total / 86400);
      var hours = Math.floor((total % 86400) / 3600);
      var mins = Math.floor((total % 3600) / 60);
      var secs = total % 60;

      node.textContent = "";
      node.appendChild(el("b", null,
        days + "d " + pad(hours) + ":" + pad(mins) + ":" + pad(secs)));
      if (label) { node.appendChild(document.createTextNode(" " + label)); }
      node.classList.remove("hidden");
      show("strip");
    }

    tick();
    timer = window.setInterval(tick, 1000);
  }

  function renderPromo() {
    var band = byId("promoBand");
    if (!band) { return; }

    var promo = holiday.promo || {};

    if (holiday.enabled !== true || !isSet(promo.headline)) {
      band.classList.add("hidden");
      return;
    }

    band.classList.remove("hidden");
    set("promoHeadline", function (n) { n.textContent = promo.headline; });
    set("promoNote", function (n) { n.textContent = isSet(promo.note) ? promo.note : ""; });

    set("promoCode", function (n) {
      if (isSet(promo.code)) {
        n.textContent = promo.code;
        n.classList.remove("hidden");
      } else {
        n.classList.add("hidden");
      }
    });

    set("promoClose", function (n) {
      n.addEventListener("click", function () { band.classList.add("hidden"); });
    });
  }

  /* ---------- top strip ----------
     Each item appears only when it has a value. With nothing set and no
     countdown the strip itself never appears. */

  var STATUS_LABEL = {
    undetected: "undetected",
    updating: "updating",
    down: "down"
  };

  function renderStrip() {
    var any = false;

    set("statusText", function (node) {
      var key = STATUS_LABEL[cfg.status] ? cfg.status : "";
      if (!key) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = "";
      node.appendChild(el("span", "dot " + key));
      node.appendChild(el("span", null, "status: " + STATUS_LABEL[key]));
      any = true;
    });

    set("targetText", function (node) {
      var bits = [];
      if (isSet(cfg.target)) { bits.push(cfg.target); }
      if (isSet(cfg.targetBuild)) { bits.push(cfg.targetBuild); }
      if (bits.length === 0) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = bits.join(" · ");
      any = true;
    });

    set("updatedText", function (node) {
      if (!isSet(cfg.statusUpdated)) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = "updated " + cfg.statusUpdated;
      any = true;
    });

    if (any) { show("strip"); }
  }

  /* ---------- shell ---------- */

  function renderShell() {
    var name = isSet(cfg.product) ? cfg.product : "";
    var vendor = isSet(cfg.vendor) ? cfg.vendor : "";

    if (name) { document.title = name; }

    set("brandText", function (node) {
      node.textContent = "";
      if (isSet(brand.mark)) {
        var mark = new Image();
        mark.src = brand.mark;
        mark.alt = "";
        mark.onerror = function () {
          if (mark.parentNode) { mark.parentNode.removeChild(mark); }
        };
        node.appendChild(mark);
      }
      node.appendChild(document.createTextNode(name));
    });

    set("heroBackdrop", function (node) {
      if (!isSet(brand.heroBackdrop)) {
        node.classList.add("hidden");
        return;
      }
      var probe = new Image();
      probe.onload = function () {
        node.style.backgroundImage = 'url("' + brand.heroBackdrop + '")';
      };
      probe.onerror = function () { node.classList.add("hidden"); };
      probe.src = brand.heroBackdrop;
    });

    /* Two-line headline when the config carries one, with the tail of the
       second line picked out. Without it, the product name stands alone as
       it did before. */
    set("heroTitle", function (node) {
      var head = cfg.headline || {};
      node.textContent = "";

      if (!isSet(head.lead)) {
        node.textContent = name;
        return;
      }

      node.appendChild(document.createTextNode(head.lead));

      var second = el("span", "accent-line");
      if (isSet(head.rest)) {
        second.appendChild(document.createTextNode(head.rest + " "));
      }
      if (isSet(head.accent)) {
        second.appendChild(el("span", "accent-word", head.accent));
      }
      node.appendChild(second);
    });

    set("heroLead", function (node) {
      if (!isSet(cfg.tagline)) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = cfg.tagline;
    });

    set("heroLockup", function (node) {
      node.textContent = "";
      if (!isSet(brand.wordmark)) { return; }

      var title = byId("heroTitle");
      var img = new Image();
      img.className = "hero-lockup";
      img.src = brand.wordmark;
      img.alt = name;

      img.onload = function () {
        if (title) { title.classList.add("sr"); }
        node.classList.add("lockup-frame");
      };
      img.onerror = function () {
        if (img.parentNode) { img.parentNode.removeChild(img); }
      };

      node.appendChild(img);
    });

    set("footVendor", function (node) {
      node.textContent = (vendor && vendor !== name) ? vendor + " · " + name : name;
    });
  }

  /* ---------- header ---------- */

  // The rule under the header appears only once the page has moved, so the
  // header reads as part of the hero until it is actually floating over it.
  function initStuck() {
    var header = byId("top");
    if (!header) { return; }

    var ticking = false;

    function onScroll() {
      if (ticking) { return; }
      ticking = true;
      window.requestAnimationFrame(function () {
        if (window.scrollY > 4) {
          header.classList.add("stuck");
        } else {
          header.classList.remove("stuck");
        }
        ticking = false;
      });
    }

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  function initMenu() {
    var header = byId("top");
    var btn = byId("menuBtn");
    var links = byId("topLinks");
    if (!header || !btn || !links) { return; }

    btn.addEventListener("click", function () {
      var open = header.classList.toggle("menu-open");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.textContent = open ? "close" : "menu";
    });

    links.addEventListener("click", function (e) {
      if (e.target && e.target.tagName === "A") {
        header.classList.remove("menu-open");
        btn.setAttribute("aria-expanded", "false");
        btn.textContent = "menu";
      }
    });
  }

  /* ---------- about ---------- */

  function renderAbout() {
    var about = cfg.about || {};
    var body = arr(about.body);

    if (body.length === 0) {
      hide("about");
      warn("about.body is empty — the About section was removed.");
      return;
    }

    set("aboutTitle", function (node) {
      node.textContent = isSet(about.title) ? about.title : "About";
    });

    set("aboutBody", function (node) {
      node.textContent = "";
      body.forEach(function (p) { node.appendChild(el("p", null, p)); });
    });
  }

  /* ---------- plans ---------- */

  /* A shop card: an art panel on top with its ribbon, then the name, the
     features, and a foot holding the price and the button. Everything on
     it comes out of the plan's own entry; nothing is drawn that the config
     did not ask for. */
  function planCard(plan) {
    var card = el("div", "plan shop");

    card.appendChild(planArt(plan));

    var body = el("div", "plan-body");
    body.appendChild(el("div", "plan-name", plan.name || plan.id || ""));
    if (isSet(plan.note)) { body.appendChild(el("div", "plan-note", plan.note)); }

    var feats = arr(plan.features);
    if (feats.length) {
      var ul = el("ul");
      feats.forEach(function (f) { ul.appendChild(el("li", null, f)); });
      body.appendChild(ul);
    }
    card.appendChild(body);

    var foot = el("div", "plan-foot");

    var symbol = isSet(cfg.currency) ? cfg.currency : "";
    var price = el("div", "plan-price");
    price.appendChild(el("span", "from", "from"));
    price.appendChild(document.createTextNode(symbol + (isSet(plan.price) ? plan.price : "")));
    if (isSet(plan.priceBefore)) {
      price.appendChild(el("span", "was", symbol + plan.priceBefore));
    }
    foot.appendChild(price);
    foot.appendChild(buyControl(plan));

    card.appendChild(foot);
    return card;
  }

  /* The panel at the top of a card. An image if the plan names one, the
     plan's own name drawn large if it does not, and over it the ribbon,
     the cut, and the countdown. */
  function planArt(plan) {
    var art = el("div", "plan-art");

    if (isSet(plan.art)) {
      var img = new Image();
      img.alt = "";
      img.src = plan.art;
      img.onerror = function () { art.removeChild(img); art.classList.add("drawn"); };
      art.appendChild(img);
    } else {
      art.classList.add("drawn");
      art.appendChild(el("span", "plan-art-word", plan.name || ""));
    }

    if (isSet(plan.badge)) { art.appendChild(el("span", "plan-ribbon", plan.badge)); }

    var tags = el("div", "plan-tags");

    var cut = percentOff(plan);
    if (cut) { tags.appendChild(el("span", "tag-off", "\u2212" + cut + "% OFF")); }

    if (isSet(plan.dealEnds)) {
      var clock = el("span", "tag-clock");
      if (armDeal(clock, plan.dealEnds)) { tags.appendChild(clock); }
    }

    if (tags.childNodes.length) { art.appendChild(tags); }
    return art;
  }

  /* Whole percent off, only when both prices are real numbers and the old
     one is actually higher. A cut that does not add up is not shown. */
  function percentOff(plan) {
    var now = Number(String(plan.price).replace(",", "."));
    var was = Number(String(plan.priceBefore).replace(",", "."));
    if (!isFinite(now) || !isFinite(was) || was <= now || was <= 0) { return 0; }
    return Math.round((1 - now / was) * 100);
  }

  /* The countdown on a card. Returns false when the date is unreadable or
     already past, and the tag is left off rather than showing zeros. */
  function armDeal(node, ends) {
    var at = new Date(ends).getTime();
    if (isNaN(at)) {
      warn("a plan's dealEnds is not a date the browser understands.");
      return false;
    }
    if (at <= Date.now()) { return false; }

    function tick() {
      var left = at - Date.now();
      if (left <= 0) {
        node.parentNode && node.parentNode.removeChild(node);
        window.clearInterval(timer);
        return;
      }
      var s = Math.floor(left / 1000);
      var d = Math.floor(s / 86400);
      var h = Math.floor((s % 86400) / 3600);
      var m = Math.floor((s % 3600) / 60);
      var sec = s % 60;
      node.textContent = (d > 0 ? d + "d " : "") + p2(h) + ":" + p2(m) + ":" + p2(sec);
    }

    function p2(n) { return n < 10 ? "0" + n : String(n); }

    tick();
    var timer = window.setInterval(tick, 1000);
    return true;
  }

  /* The band above the plans. The cheapest price and the biggest cut are
     read off the plans, so the band cannot claim what the cards do not. */
  function shopStrip() {
    var strip = cfg.shopStrip || {};
    var symbol = isSet(cfg.currency) ? cfg.currency : "";

    var cheapest = null;
    var biggest = 0;

    arr(cfg.planGroups).forEach(function (g) {
      arr(g.plans).forEach(function (p) {
        var n = Number(String(p.price).replace(",", "."));
        if (isFinite(n) && (cheapest === null || n < cheapest)) { cheapest = n; }
        var cut = percentOff(p);
        if (cut > biggest) { biggest = cut; }
      });
    });

    var cells = [];
    if (cheapest !== null) { cells.push(["From", symbol + cheapest]); }
    if (biggest > 0) { cells.push(["Up to", "\u2212" + biggest + "% off"]); }
    if (isSet(strip.delivery)) { cells.push(["Delivery", strip.delivery]); }
    if (isSet(strip.support)) { cells.push(["Support", strip.support]); }

    if (cells.length === 0) { return null; }

    var row = el("div", "shop-strip");
    cells.forEach(function (pair) {
      var cell = el("div", "scell");
      cell.appendChild(el("span", "k", pair[0]));
      cell.appendChild(el("span", "v", pair[1]));
      row.appendChild(cell);
    });
    return row;
  }

  /* ---------- buying ----------
     A plan's button does one of three things, decided by what the server
     says: with no server behind the page it is the Discord link it always
     was; signed out it sends them to verify; verified it opens a delivery
     and the chat with it. */

  var buyButtons = [];

  function buyControl(plan) {
    var b = el("button", "btn btn-block buy", "Buy");
    b.type = "button";
    b.setAttribute("data-plan", plan.key || "");

    b.addEventListener("click", function () { onBuy(plan, b); });

    buyButtons.push(b);
    paintBuy(b);
    return b;
  }

  function paintBuy(b) {
    var state = window.STORE_SESSION;

    if (!state || state.offline || !state.discordReady) {
      b.textContent = "Buy";
      b.disabled = false;
      return;
    }
    if (!state.user) {
      b.textContent = "Verify with Discord";
      b.disabled = false;
      return;
    }
    b.textContent = "Buy";
    b.disabled = !b.getAttribute("data-plan");
  }

  function onBuy(plan, b) {
    var state = window.STORE_SESSION;

    // No server, or Discord not set up on it: the old path, unchanged.
    if (!state || state.offline || !state.discordReady) {
      var href = primaryLink();
      if (href) { window.open(href, "_blank", "noopener"); }
      return;
    }

    if (!state.user) {
      window.Session.login();
      return;
    }

    if (!plan.key) {
      warn("plan \"" + (plan.id || plan.name) + "\" has no key, so it cannot " +
           "be ordered — add one that matches server/config.js.");
      return;
    }

    if (!window.Checkout) {
      warn("checkout.js did not load — the order could not be started.");
      return;
    }

    // The checkout walks them through time and payment, opens the order,
    // and the chat opens on the summary it wrote.
    window.Checkout.open(plan);
  }

  // Called by the checkout once an order exists, so the floating button and
  // its unread count catch up without a reload.
  window.onOrderOpened = function () { refreshDeliveries(); };


  function renderPlans() {
    var groups = arr(cfg.planGroups);

    if (groups.length === 0) {
      hide("plans");
      warn("planGroups is empty — the Plans section was removed.");
      return;
    }

    set("planGroups", function (root) {
      root.textContent = "";

      var strip = shopStrip();
      if (strip) { root.appendChild(strip); }

      groups.forEach(function (g) {
        var plans = arr(g.plans);
        if (plans.length === 0) { return; }

        var block = el("div", "plan-group");

        var head = el("div", "plan-group-head");
        head.appendChild(el("strong", null, g.label || g.id || ""));
        if (isSet(g.blurb)) { head.appendChild(el("span", null, g.blurb)); }
        block.appendChild(head);

        var grid = el("div", "plans");
        plans.forEach(function (p) { grid.appendChild(planCard(p)); });
        block.appendChild(grid);

        root.appendChild(block);
      });
    });
  }

  /* ---------- identity, admin entry, deliveries ----------
     Who is signed in comes from the server, and so does whether they are
     an admin: the panel link is not a secret kept in the browser, it is a
     door the server refuses to anyone whose Discord id is not listed. */

  function renderSession(state) {
    window.STORE_SESSION = state;

    buyButtons.forEach(paintBuy);
    renderNavAuth(state);
    renderAdminLink(state);
    renderMe(state);
    renderCoins(state && state.user ? state.coins : null);
    paintPurse(state && state.user ? state.coins : null);
    refreshDeliveries();
  }

  /* The button top right. With a server behind the page it is the way in:
     Login, which goes to Discord and comes back verified. Signed in it has
     nothing left to say, so the name and avatar take its place. With no
     server it stays the Discord link it has always been. */
  function renderNavAuth(state) {
    var btn = byId("navDiscord");
    if (!btn) { return; }

    if (!state || state.offline || !state.discordReady) {
      btn.textContent = "Discord";
      btn.href = primaryLink() || "#";
      btn.target = "_blank";
      btn.rel = "noopener";
      btn.classList.remove("hidden");
      return;
    }

    if (state.user) {
      btn.classList.add("hidden");
      return;
    }

    btn.textContent = "Login";
    btn.href = "/auth/discord";
    btn.removeAttribute("target");
    btn.removeAttribute("rel");
    btn.classList.remove("hidden");
  }

  function renderAdminLink(state) {
    hide("adminLink");

    var admin = cfg.admin;
    var link = byId("adminLink");
    if (!link || !admin || admin.enabled !== true) { return; }

    link.href = isSet(admin.url) ? admin.url : "admin.html";
    link.textContent = isSet(admin.label) ? admin.label : "Admin";

    if (state && state.user && state.user.isAdmin) { show("adminLink"); }
  }

  function renderMe(state) {
    var host = byId("meBox");
    if (!host) { return; }

    host.textContent = "";

    if (!state || state.offline || !state.discordReady || !state.user) {
      host.classList.add("hidden");
      return;
    }

    var img = document.createElement("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.src = state.user.avatar || "";

    var out = el("button", "out", "sign out");
    out.type = "button";
    out.addEventListener("click", function () {
      window.Session.logout(function () { window.location.reload(); });
    });

    host.appendChild(img);
    host.appendChild(el("span", "who", state.user.username));
    host.appendChild(out);
    host.classList.remove("hidden");
  }

  /* The delivery button carries the count of threads with something new
     in them, and opens the most recent one. */
  function refreshDeliveries() {
    var btn = byId("deliverBtn");
    var fab = byId("chatFab");
    var both = [btn, fab].filter(Boolean);
    if (both.length === 0) { return; }

    function hideBoth() {
      both.forEach(function (n) { n.classList.add("hidden"); });
    }

    var state = window.STORE_SESSION;
    if (!state || !state.user) { return hideBoth(); }

    window.Session.api("/api/orders/mine").then(function (data) {
      var orders = arr(data.orders);
      if (orders.length === 0) { return hideBoth(); }

      var unread = 0;
      orders.forEach(function (o) { unread += Number(o.unreadForBuyer) || 0; });

      both.forEach(function (node) {
        node.textContent = "Open delivery";
        if (unread > 0) { node.appendChild(el("span", "dot", unread)); }
        node.onclick = function () { window.Chat.open(orders[0].id); };
        node.classList.remove("hidden");
      });
    }).catch(hideBoth);
  }

  /* The setup hours no longer sit on the page. They are step two of the
     checkout, built from the same booking config by checkout.js. */

  /* ---------- trust strip and tiles ---------- */

  /* The games section. The category row filters the cards; a card opens
     its board underneath, and clicking the open one closes it again.
     Mines is the only board written so far: another game in the list
     without a board of its own says so instead of drawing an empty box. */
  function renderGames() {
    var games = cfg.games || {};
    var list = arr(games.list);

    if (games.enabled === false || list.length === 0) {
      hide("games");
      return;
    }

    show("games");
    set("gamesTitle", function (n) { n.textContent = games.title || "Games"; });
    if (isSet(games.lead)) {
      set("gamesLead", function (n) { n.textContent = games.lead; });
    } else {
      hide("gamesLead");
    }

    var cats = arr(games.categories);
    var picked = cats.length ? cats[0].id : "all";

    var catRow = byId("gameCats");
    var grid = byId("gameGrid");
    var stage = byId("gameStage");
    if (!grid || !stage) { return; }

    function drawCards() {
      grid.textContent = "";

      list.filter(function (g) {
        return picked === "all" || !g.category || g.category === picked;
      }).forEach(function (g) {
        var card = el("button", "game");
        card.type = "button";

        var art = el("div", "game-art");
        if (isSet(g.art)) {
          var img = new Image();
          img.alt = "";
          img.src = g.art;
          img.onerror = function () { art.removeChild(img); };
          art.appendChild(img);
        }
        if (isSet(g.tag)) { art.appendChild(el("span", "tag", g.tag)); }
        card.appendChild(art);

        var body = el("div", "game-body");
        body.appendChild(el("div", "game-name", g.name || g.id || ""));
        if (isSet(g.lead)) { body.appendChild(el("div", "game-lead", g.lead)); }
        card.appendChild(body);

        card.addEventListener("click", function () { openGame(g, card); });
        grid.appendChild(card);
      });
    }

    function openGame(game, card) {
      var already = card.classList.contains("on");

      var all = grid.querySelectorAll(".game");
      for (var i = 0; i < all.length; i += 1) { all[i].classList.remove("on"); }

      stage.textContent = "";
      if (already) { return; }

      card.classList.add("on");

      var state = window.STORE_SESSION;
      if (state && !state.offline && state.discordReady && !state.user) {
        var ask = el("p", "mn-say", "Sign in with Discord to play.");
        stage.appendChild(ask);
        return;
      }

      if (game.id === "mines" && window.Mines) {
        window.Mines.mount(stage);
        return;
      }

      stage.appendChild(el("p", "mn-say", "This one is not built yet."));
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

    renderPurse();
    drawCards();
  }

  /* The wallet strip at the top of the games section: the artwork, the
     balance as the server last said it, and the line about what a coin is
     and is not. Signed out it shows a dash rather than a number nobody
     owns. */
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
      img.onerror = function () { root.removeChild(art); };
      art.appendChild(img);
      root.appendChild(art);
    }

    var body = el("div", "purse-body");

    if (isSet(coins.label)) { body.appendChild(el("span", "purse-k", coins.label)); }

    var value = el("strong", "purse-v", "\u2014");
    value.id = "purseValue";
    body.appendChild(value);

    if (isSet(coins.note)) { body.appendChild(el("span", "purse-note", coins.note)); }
    root.appendChild(body);

    show("purse");
    paintPurse(window.STORE_SESSION && window.STORE_SESSION.user
      ? window.STORE_SESSION.coins
      : null);
  }

  function paintPurse(value) {
    var node = byId("purseValue");
    if (!node) { return; }

    var text = (value === null || value === undefined)
      ? "\u2014"
      : Number(value).toLocaleString("en-US");

    node.textContent = text;
    /* The outline behind the glyphs is a copy of the same text, so it has
       to be told what the text now says. */
    node.setAttribute("data-coins", text);
  }

  /* The balance beside the account, kept in step with the board. */
  function renderCoins(value) {
    var chip = byId("coinChip");
    if (!chip) { return; }

    if (value === null || value === undefined) {
      chip.classList.add("hidden");
      return;
    }

    var short = (cfg.coins && cfg.coins.short) || "HC";
    chip.textContent = value + " " + short;
    chip.classList.remove("hidden");
  }

  window.onCoinsChanged = function (value) {
    renderCoins(value);
    paintPurse(value);
  };

  function renderTrust() {
    var root = byId("trust");
    if (!root) { return; }

    var cells = arr(cfg.trust).filter(function (c) {
      return c && isSet(c.value);
    });

    if (cells.length === 0) {
      root.classList.add("hidden");
      warn("config.trust is empty — the strip under the hero stayed off.");
      return;
    }

    root.textContent = "";
    cells.forEach(function (c) {
      var cell = el("div", "cell");
      cell.appendChild(el("span", "v", c.value));
      if (isSet(c.label)) { cell.appendChild(el("span", "l", c.label)); }
      root.appendChild(cell);
    });

    root.classList.remove("hidden");
  }

  function renderTiles() {
    var root = byId("tiles");
    if (!root) { return; }

    var tiles = arr(cfg.tiles).filter(function (t) {
      return t && isSet(t.title);
    });

    if (tiles.length === 0) {
      root.classList.add("hidden");
      return;
    }

    root.textContent = "";
    tiles.forEach(function (t) {
      var card = el("div", "tile");
      if (isSet(t.tag)) { card.appendChild(el("span", "tag", t.tag)); }
      card.appendChild(el("h3", null, t.title));
      if (isSet(t.text)) { card.appendChild(el("p", null, t.text)); }
      root.appendChild(card);
    });

    root.classList.remove("hidden");
  }

  /* ---------- the purchase notice ----------

     Fed by /api/recent, which returns orders that were actually paid or
     delivered — plan and time, never a buyer. No orders, no notice: the
     corner stays empty rather than showing something invented. */

  function renderRecent() {
    var root = byId("recent");
    if (!root || cfg.recent === false) { return; }

    fetch("/api/recent", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var list = data ? arr(data.recent) : [];
        if (list.length === 0) { return; }
        cycleRecent(root, list);
      })
      .catch(function () { /* offline or static preview: no notice */ });
  }

  function cycleRecent(root, list) {
    var at = 0;

    function show_() {
      var item = list[at % list.length];
      at += 1;

      root.textContent = "";

      var mark = el("div", "mark", "✔");
      var body = el("div", "what");
      body.appendChild(document.createTextNode("Someone picked up " + item.plan));
      body.appendChild(el("span", "when", ago(item.at)));

      root.appendChild(mark);
      root.appendChild(body);
      root.classList.remove("hidden");

      window.setTimeout(function () { root.classList.add("up"); }, 40);
      window.setTimeout(function () { root.classList.remove("up"); }, 6500);
    }

    window.setTimeout(show_, 4000);
    window.setInterval(show_, 17000);
  }

  function ago(iso) {
    var then = new Date(iso).getTime();
    if (isNaN(then)) { return ""; }

    var mins = Math.max(1, Math.round((Date.now() - then) / 60000));
    if (mins < 60) { return mins + " min ago"; }

    var hours = Math.round(mins / 60);
    if (hours < 24) { return hours + (hours === 1 ? " hour ago" : " hours ago"); }

    var days = Math.round(hours / 24);
    return days + (days === 1 ? " day ago" : " days ago");
  }

  /* ---------- vouches ----------
     Rendered only from entries present in the config. An empty list takes
     the section and its menu link off the page entirely. */

  function vouchCard(v) {
    var card = el("div", "vouch");

    card.appendChild(el("p", "vouch-text", v.text));

    var meta = el("div", "vouch-meta");
    var hasMeta = false;

    if (isSet(v.name)) {
      if (isHttp(v.link)) {
        var a = el("a", "who", v.name);
        a.href = v.link.trim();
        a.target = "_blank";
        a.rel = "noopener";
        meta.appendChild(a);
      } else {
        meta.appendChild(el("span", "who", v.name));
      }
      hasMeta = true;
    }

    if (isSet(v.plan)) {
      meta.appendChild(el("span", "plan", v.plan));
      hasMeta = true;
    }

    if (isSet(v.date)) {
      meta.appendChild(el("span", "when", v.date));
      hasMeta = true;
    }

    if (hasMeta) { card.appendChild(meta); }

    return card;
  }

  function renderVouches() {
    hide("vouches");
    hide("vouchLink");

    var list = arr(cfg.vouches).filter(function (v) { return v && isSet(v.text); });
    var grid = byId("vouchGrid");
    if (list.length === 0 || !grid) { return; }

    set("vouchesTitle", function (node) {
      node.textContent = isSet(cfg.vouchesTitle) ? cfg.vouchesTitle : "Vouches";
    });

    grid.textContent = "";
    list.forEach(function (v) { grid.appendChild(vouchCard(v)); });

    show("vouches");
    show("vouchLink");
  }

  /* ---------- payment ---------- */

  function renderPayment() {
    var pay = cfg.payments || {};
    var accepted = arr(pay.accepted);
    var steps = arr(pay.steps);

    if (accepted.length === 0 && steps.length === 0) {
      hide("payment");
      warn("payments has no methods and no steps — the Payment section was removed.");
      return;
    }

    set("payHeadline", function (node) {
      if (!isSet(pay.headline)) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = pay.headline;
    });

    set("payList", function (list) {
      list.textContent = "";
      accepted.forEach(function (m) {
        var li = el("li");
        li.appendChild(el("b", null, m.name || ""));
        if (isSet(m.note)) { li.appendChild(el("span", null, m.note)); }
        list.appendChild(li);
      });
    });

    set("paySteps", function (list) {
      list.textContent = "";
      steps.forEach(function (s) { list.appendChild(el("li", null, s)); });
    });
  }

  /* ---------- media ----------
     A file that is not on disk is skipped without a trace. If none of them
     load, the section and its nav link are removed. */

  function renderGallery() {
    // Hidden until something actually loads, so a missing file can never
    // leave an empty section or a dead link in the menu.
    hide("media");
    hide("mediaLink");

    var shots = arr(cfg.gallery).filter(function (s) { return isSet(s.src); });
    var grid = byId("shotGrid");
    if (shots.length === 0 || !grid) { return; }

    var loaded = 0;

    shots.forEach(function (s) {
      var img = new Image();
      img.alt = isSet(s.caption) ? s.caption : "";
      img.loading = "lazy";

      img.onload = function () {
        loaded += 1;
        grid.appendChild(img);
        show("media");
        show("mediaLink");
      };

      img.src = s.src;
    });

    window.setTimeout(function () {
      if (loaded === 0) {
        warn("no gallery image loaded — the Media section stayed hidden.");
      }
    }, 4000);
  }

  /* ---------- terms ---------- */

  function renderTerms() {
    var rows = arr(cfg.tos);

    if (rows.length === 0) {
      hide("terms");
      warn("tos is empty — the Terms section was removed.");
      return;
    }

    set("tosIntro", function (node) {
      if (!isSet(cfg.tosIntro)) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = cfg.tosIntro;
    });

    set("tosList", function (list) {
      list.textContent = "";
      rows.forEach(function (row) {
        var li = el("li");
        li.appendChild(el("b", null, Array.isArray(row) ? row[0] : ""));
        li.appendChild(document.createTextNode(Array.isArray(row) ? row[1] : ""));
        list.appendChild(li);
      });
    });

    set("tosOutro", function (node) {
      if (!isSet(cfg.tosOutro)) {
        node.classList.add("hidden");
        return;
      }
      node.textContent = cfg.tosOutro;
    });
  }

  /* ---------- boot ---------- */

  applyHoliday();
  initStuck();
  initMenu();
  renderCountdown();
  renderPromo();
  renderStrip();
  renderShell();
  wireLinks();
  renderAbout();
  renderPlans();
  renderTrust();
  renderTiles();
  renderGames();
  renderRecent();
  renderVouches();
  renderPayment();
  renderGallery();
  renderTerms();

  // Everything above has written its markup; reveal the page in one step
  // rather than letting sections pop in as they render.
  // Who is signed in arrives after the page is already on screen, so the
  // header and the Buy buttons settle into their real state then.
  if (window.Session) {
    window.Session.load(renderSession);
  } else {
    warn("session.js did not load — buying falls back to the Discord link.");
  }

  function reveal() {
    if (document.body.classList.contains("ready")) { return; }
    document.body.classList.add("ready");
    armRise();
  }

  /* Every visible section lifts in once, the moment it is near the viewport.
     A browser without IntersectionObserver, or a visitor who asked for less
     motion, gets the whole page shown at once. */
  function armRise() {
    var sections = [];
    var all = document.querySelectorAll("main > section");

    for (var i = 0; i < all.length; i++) {
      if (all[i].classList.contains("hidden")) { continue; }
      if (all[i].id === "hero") { continue; }
      all[i].setAttribute("data-rise", "");
      sections.push(all[i]);
    }

    var still = window.matchMedia &&
                window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (still || !("IntersectionObserver" in window)) {
      sections.forEach(function (s) { s.classList.add("in"); });
      return;
    }

    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) { return; }
        entry.target.classList.add("in");
        seen.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });

    sections.forEach(function (s) { seen.observe(s); });

    /* A backstop. A tab that never gets a frame — in the background, or
       throttled by the browser — gets no callback, and a section must never
       be left invisible because of it. */
    window.setTimeout(function () {
      sections.forEach(function (s) {
        if (s.classList.contains("in")) { return; }
        var box = s.getBoundingClientRect();
        if (box.top < window.innerHeight && box.bottom > 0) {
          s.classList.add("in");
          seen.unobserve(s);
        }
      });
    }, 1200);
  }

  if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
    document.fonts.ready.then(reveal);
    window.setTimeout(reveal, 900);   // never wait on a font that fails
  } else {
    reveal();
  }

  window.addEventListener("pagehide", function () {
    if (snowStop) { snowStop(); }
  });
})();
