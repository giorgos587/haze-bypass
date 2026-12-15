/* The panel.

   Everything here comes from the server, and the server hands it over
   only to a Discord account whose id is listed in ADMIN_DISCORD_IDS. An
   account that is not on that list sees the same page with nothing in it,
   because there is nothing in it to see. */

(function () {
  "use strict";

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  var STATUS_LABEL = {
    open: "open",
    paid: "paid",
    delivered: "delivered",
    cancelled: "cancelled"
  };

  var state = { month: "", query: "", status: "", orders: [], stats: null };

  /* ---------- helpers ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = String(text); }
    return n;
  }

  function byId(id) { return document.getElementById(id); }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function money(n) {
    var v = Math.round(Number(n) * 100) / 100;
    if (!isFinite(v)) { return "0"; }
    return (Math.round(v) === v) ? String(v) : v.toFixed(2);
  }

  function thisMonthKey() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1);
  }

  function prettyMonth(key) {
    var m = /^(\d{4})-(\d{2})$/.exec(key || "");
    if (!m) { return key || ""; }
    return MONTHS[+m[2] - 1] + " " + m[1];
  }

  function prettyStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return ""; }
    return DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()] +
      "  " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function prettySlot(slot) {
    if (!slot || !slot.date) { return "—"; }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(slot.date);
    if (!m) { return slot.date + " " + (slot.time || ""); }
    var wd = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
    return DAYS[wd] + " " + (+m[3]) + " " + MONTHS[+m[2] - 1] +
      (slot.time ? "  " + slot.time : "");
  }

  function gate(message) {
    var node = byId("gateMsg");
    var body = byId("panelBody");
    if (body) { body.classList.toggle("hidden", !!message); }
    if (!node) { return; }
    node.textContent = message || "";
    node.classList.toggle("hidden", !message);
  }

  /* ---------- header identity ---------- */

  function renderMe(session) {
    var host = byId("meBox");
    if (!host) { return; }

    host.textContent = "";
    if (!session.user) { host.classList.add("hidden"); return; }

    var img = document.createElement("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.src = session.user.avatar || "";

    var out = el("button", "out", "sign out");
    out.type = "button";
    out.addEventListener("click", function () {
      window.Session.logout(function () { window.location.href = "index.html"; });
    });

    host.appendChild(img);
    host.appendChild(el("span", "who", session.user.username));
    host.appendChild(out);
    host.classList.remove("hidden");
  }

  /* ---------- loading ---------- */

  function load() {
    var q = "?month=" + encodeURIComponent(state.month);

    return window.Session.api("/api/admin/orders" + q).then(function (data) {
      state.orders = data.orders || [];
      state.stats = data.stats || null;
      paintMonths(data.months || []);
      paintOpen();
      paintTiles();
      paintPanels();
      paintTable();
      loadWallets();
    }).catch(function (err) {
      if (err.status === 403) {
        gate("This Discord account is not on the admin list. Add its user id to " +
             "ADMIN_DISCORD_IDS on the server and restart.");
      } else if (err.status === 401) {
        gate("Not signed in.");
      } else {
        gate("Could not reach the server: " + err.message);
      }
    });
  }

  function paintMonths(months) {
    var sel = byId("monthSel");
    if (!sel) { return; }

    var keys = months.slice();
    if (keys.indexOf(state.month) === -1) { keys.unshift(state.month); }

    sel.textContent = "";
    keys.forEach(function (k) {
      var o = el("option", null, prettyMonth(k));
      o.value = k;
      if (k === state.month) { o.selected = true; }
      sel.appendChild(o);
    });
  }

  /* ---------- open deliveries ---------- */

  function paintOpen() {
    var host = byId("openList");
    if (!host) { return; }

    host.textContent = "";

    var open = state.orders.filter(function (o) {
      return o.status === "open" || o.status === "paid";
    });

    if (open.length === 0) {
      host.appendChild(el("p", "empty-note", "No delivery is open this month."));
      return;
    }

    open.forEach(function (o) {
      var card = el("div", "delivery" + (o.unreadForStaff > 0 ? " hot" : ""));

      var top = el("div", "delivery-top");

      var img = document.createElement("img");
      img.className = "delivery-avatar";
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.src = o.user ? (o.user.avatar || "") : "";

      var who = el("div", "delivery-who");
      who.appendChild(el("strong", null, o.user ? o.user.username : "buyer"));
      who.appendChild(el("span", "delivery-plan",
        o.plan + "  ·  €" + money(o.price)));

      top.appendChild(img);
      top.appendChild(who);
      top.appendChild(el("span", "pill " + o.status, STATUS_LABEL[o.status] || o.status));

      var meta = el("div", "delivery-meta");
      meta.appendChild(el("span", null, "opened " + prettyStamp(o.createdAt)));
      if (o.slot && o.slot.date) {
        meta.appendChild(el("span", null, "setup " + prettySlot(o.slot)));
      }
      if (o.lastMessageAt) {
        meta.appendChild(el("span", null, "last message " + prettyStamp(o.lastMessageAt)));
      }

      var openBtn = el("button", "btn btn-primary", "Open delivery");
      openBtn.type = "button";
      if (o.unreadForStaff > 0) {
        openBtn.appendChild(el("span", "dot", o.unreadForStaff));
      }
      openBtn.addEventListener("click", function () {
        window.Chat.open(o.id, { onChange: function () { load(); } });
      });

      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(openBtn);
      host.appendChild(card);
    });
  }

  /* ---------- stats ---------- */

  function tile(k, v, sub, accent) {
    var t = el("div", "tile" + (accent ? " accent" : ""));
    t.appendChild(el("span", "k", k));
    t.appendChild(el("div", "v", v));
    if (sub) { t.appendChild(el("span", "sub", sub)); }
    return t;
  }

  function topOf(map) {
    var best = null;
    Object.keys(map || {}).forEach(function (k) {
      if (best === null || map[k] > map[best]) { best = k; }
    });
    return best;
  }

  function paintTiles() {
    var host = byId("tiles");
    var s = state.stats;
    if (!host || !s) { return; }

    host.textContent = "";

    host.appendChild(tile("Revenue", "€" + money(s.revenue),
      s.earners + " paid of " + s.total, true));
    host.appendChild(tile("Orders", s.total, prettyMonth(state.month)));
    host.appendChild(tile("Delivered", s.byStatus.delivered,
      s.byStatus.open + " still open"));
    host.appendChild(tile("Cancelled", s.byStatus.cancelled,
      s.byStatus.paid + " paid, waiting"));
    host.appendChild(tile("Average", "€" + money(s.average), "per paid order"));

    var hour = topOf(s.byHour);
    host.appendChild(tile("Busiest hour", hour || "—",
      hour ? s.byHour[hour] + " booked" : "no setup times picked"));
  }

  function bars(host, map, formatter, alt) {
    if (!host) { return; }
    host.textContent = "";

    var keys = Object.keys(map || {});
    if (keys.length === 0) {
      host.appendChild(el("p", "empty-note", "Nothing this month."));
      return;
    }

    var max = 0;
    keys.forEach(function (k) { if (map[k] > max) { max = map[k]; } });
    keys.sort(function (a, b) { return map[b] - map[a]; });

    keys.forEach(function (k) {
      var row = el("div", "bar-row");
      row.appendChild(el("span", "lbl", k));
      row.appendChild(el("span", "num", formatter(map[k])));
      var track = el("div", "track");
      var fill = el("div", "fill" + (alt ? " alt" : ""));
      fill.style.width = (max ? Math.round((map[k] / max) * 100) : 0) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      host.appendChild(row);
    });
  }

  function paintPanels() {
    var s = state.stats;
    if (!s) { return; }

    bars(byId("planBars"), s.byPlan, function (v) { return "€" + money(v); }, false);
    bars(byId("methodBars"), s.byMethod, function (v) { return "€" + money(v); }, true);

    var days = {};
    (s.byWeekday || []).forEach(function (count, i) {
      if (count > 0) { days[DAYS[i]] = count; }
    });
    bars(byId("dayBars"), days, function (v) { return String(v); }, true);
  }

  /* ---------- the table ---------- */

  function paintTable() {
    var body = byId("ledgerBody");
    var count = byId("rowCount");
    if (!body) { return; }

    var q = state.query.toLowerCase();
    var list = state.orders.filter(function (o) {
      if (state.status && o.status !== state.status) { return false; }
      if (!q) { return true; }
      return [o.user ? o.user.username : "", o.plan, o.method, o.note]
        .join(" ").toLowerCase().indexOf(q) !== -1;
    });

    if (count) {
      count.textContent = list.length + (list.length === 1 ? " order" : " orders");
    }

    body.textContent = "";

    if (list.length === 0) {
      var tr = el("tr");
      var td = el("td", null, "Nothing here yet.");
      td.colSpan = 8;
      tr.appendChild(td);
      body.appendChild(tr);
      return;
    }

    list.forEach(function (o) {
      var row = el("tr");

      row.appendChild(el("td", "when", prettyStamp(o.createdAt)));
      row.appendChild(el("td", null, o.user ? o.user.username : "—"));
      row.appendChild(el("td", null, o.plan || "—"));
      row.appendChild(el("td", "when", prettySlot(o.slot)));
      row.appendChild(el("td", null, o.method || "—"));
      row.appendChild(el("td", "money", "€" + money(o.price)));

      var st = el("td");
      st.appendChild(el("span", "pill " + o.status, STATUS_LABEL[o.status] || o.status));
      if (o.unreadForStaff > 0) {
        st.appendChild(el("span", "pill open", o.unreadForStaff + " new"));
      }
      row.appendChild(st);

      var acts = el("td", "acts");
      var openBtn = el("button", "mini", "open");
      openBtn.type = "button";
      openBtn.addEventListener("click", function () {
        window.Chat.open(o.id, { onChange: function () { load(); } });
      });
      acts.appendChild(openBtn);
      row.appendChild(acts);

      body.appendChild(row);
    });
  }

  /* ---------- controls ---------- */

  function initBar() {
    var sel = byId("monthSel");
    if (sel) {
      sel.addEventListener("change", function () {
        state.month = sel.value;
        load();
      });
    }

    var q = byId("searchIn");
    if (q) {
      q.addEventListener("input", function () {
        state.query = q.value;
        paintTable();
      });
    }

    var st = byId("statusFilter");
    if (st) {
      st.addEventListener("change", function () {
        state.status = st.value;
        paintTable();
      });
    }

    var ex = byId("exportBtn");
    if (ex) {
      ex.addEventListener("click", function () {
        var blob = new Blob([JSON.stringify(state.orders, null, 2)],
          { type: "application/json" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "haze-orders-" + state.month + ".json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      });
    }
  }

  /* ---------- Haze Coins ----------

     The balances the games run on. The server owns every number here; this
     table only shows them, and the box above it sends one movement at a
     time with the reason that will sit in the buyer's own ledger. */

  function loadWallets() {
    return window.Session.api("/api/admin/wallets").then(function (data) {
      paintWallets(data.wallets || []);
    }).catch(function (err) {
      coinSay(err.message, true);
    });
  }

  function paintWallets(list) {
    var body = document.getElementById("walletBody");
    if (!body) { return; }

    body.textContent = "";

    if (list.length === 0) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 4;
      cell.className = "hint";
      cell.textContent = "No wallet has moved yet.";
      empty.appendChild(cell);
      body.appendChild(empty);
      return;
    }

    list.forEach(function (w) {
      var tr = document.createElement("tr");

      [w.username || "—", w.id, String(w.balance), w.lastAt ? w.lastAt.slice(0, 16).replace("T", " ") : "—"]
        .forEach(function (text, i) {
          var td = document.createElement("td");
          td.textContent = text;
          if (i === 1) { td.className = "mono"; }
          tr.appendChild(td);
        });

      tr.addEventListener("click", function () {
        var field = document.getElementById("coinUser");
        if (field) { field.value = w.id; field.focus(); }
      });

      body.appendChild(tr);
    });
  }

  function coinSay(text, bad) {
    var node = document.getElementById("coinMsg");
    if (!node) { return; }
    node.textContent = text || "";
    node.style.color = bad ? "#e79aa6" : "";
  }

  function wireCoins() {
    var button = document.getElementById("coinGive");
    if (!button) { return; }

    button.addEventListener("click", function () {
      var id = (document.getElementById("coinUser").value || "").trim();
      var amount = Math.floor(Number(document.getElementById("coinAmount").value));
      var reason = (document.getElementById("coinReason").value || "").trim();

      if (!id) { return coinSay("which account", true); }
      if (!isFinite(amount) || amount === 0) { return coinSay("how many coins", true); }

      button.disabled = true;
      coinSay("");

      window.Session.api("/api/admin/wallets/grant", {
        method: "POST",
        body: { userId: id, amount: amount, reason: reason }
      }).then(function (data) {
        button.disabled = false;
        document.getElementById("coinAmount").value = "";
        paintWallets(data.wallets || []);
        coinSay("balance is now " + data.balance);
      }).catch(function (err) {
        button.disabled = false;
        coinSay(err.message, true);
      });
    });
  }

  /* ---------- boot ---------- */

  function boot() {
    state.month = thisMonthKey();
    initBar();
    wireCoins();

    window.Session.load(function (session) {
      renderMe(session);

      if (session.offline) {
        gate("No server is answering. Start it with: node server/server.js");
        return;
      }
      if (!session.discordReady) {
        gate("Discord sign-in is not configured on the server, so nobody can " +
             "be an admin yet. See server/README.md.");
        return;
      }
      if (!session.user) {
        gate("Sign in with Discord on the site first, then come back.");
        return;
      }
      if (!session.user.isAdmin) {
        gate("This Discord account is not on the admin list.");
        return;
      }

      gate("");
      load();
    });

    document.body.classList.add("ready");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
