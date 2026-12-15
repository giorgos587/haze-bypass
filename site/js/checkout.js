/* Checkout, in three steps.

   1. the plan they picked, with the price the server will charge
   2. the day and the hour the setup happens, out of the open windows
   3. how they pay

   Nothing is charged here and nothing is reserved. At the end the order is
   opened on the server, which writes the summary as the first message of
   the delivery chat, and the chat opens on it. */

(function () {
  "use strict";

  var root = null;
  var elSteps = null;
  var elBody = null;
  var elBack = null;
  var elNext = null;
  var elError = null;

  var state = {
    plan: null,        // the plan object out of the site config
    step: 1,
    day: null,         // {year, month, day, weekday, offset}
    slot: null,        // minutes from midnight of that day
    method: "",
    voucher: null,     // a redeemed cut, if they hold one for this plan
    offers: null       // what the wallet has, asked for once per checkout
  };

  var STEPS = ["Plan", "Setup time", "Payment"];
  var DAY = 1440;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = String(text); }
    return n;
  }

  function cfg() { return window.STORE_CONFIG || {}; }
  function booking() { return cfg().booking || {}; }

  function money(v) {
    var symbol = cfg().currency || "€";
    return symbol + v;
  }

  /* ---------- building ---------- */

  function build() {
    if (root) { return; }

    root = el("div", "co hidden");

    var card = el("div", "co-card");

    var head = el("div", "co-head");
    head.appendChild(el("strong", "co-title", "Checkout"));
    var close = el("button", "co-close", "×");
    close.type = "button";
    close.addEventListener("click", hide);
    head.appendChild(close);

    elSteps = el("div", "co-steps");
    elBody = el("div", "co-body");
    elError = el("p", "co-error hidden");

    var foot = el("div", "co-foot");
    elBack = el("button", "btn", "Back");
    elBack.type = "button";
    elBack.addEventListener("click", function () { go(state.step - 1); });

    elNext = el("button", "btn btn-primary", "Next");
    elNext.type = "button";
    elNext.addEventListener("click", next);

    foot.appendChild(elBack);
    foot.appendChild(elNext);

    card.appendChild(head);
    card.appendChild(elSteps);
    card.appendChild(elBody);
    card.appendChild(elError);
    card.appendChild(foot);
    root.appendChild(card);

    root.addEventListener("click", function (e) {
      if (e.target === root) { hide(); }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && isOpen()) { hide(); }
    });

    document.body.appendChild(root);
  }

  function say(message) {
    elError.textContent = message || "";
    elError.classList.toggle("hidden", !message);
  }

  function paintSteps() {
    elSteps.textContent = "";
    STEPS.forEach(function (name, i) {
      var n = i + 1;
      var chip = el("span", "co-step" +
        (n === state.step ? " on" : "") + (n < state.step ? " done" : ""));
      chip.appendChild(el("b", null, n));
      chip.appendChild(document.createTextNode(name));
      elSteps.appendChild(chip);
    });
  }

  /* ---------- step 1, the plan ---------- */

  function paintPlan() {
    var plan = state.plan;

    var box = el("div", "co-plan");
    box.appendChild(el("div", "co-plan-name", plan.name || ""));
    box.appendChild(el("div", "co-plan-price", money(plan.price)));
    if (plan.note) { box.appendChild(el("div", "co-plan-note", plan.note)); }

    var feats = Array.isArray(plan.features) ? plan.features : [];
    if (feats.length) {
      var ul = el("ul", "co-plan-feats");
      feats.forEach(function (f) { ul.appendChild(el("li", null, f)); });
      box.appendChild(ul);
    }

    elBody.appendChild(box);
    elBody.appendChild(el("p", "co-note",
      "The price is fixed on the server. Nothing is charged on this page."));
  }

  /* ---------- step 2, the setup time ---------- */

  function paintTime() {
    var B = window.Booking;
    var book = booking();

    if (!B || book.enabled !== true) {
      elBody.appendChild(el("p", "co-note",
        "No setup windows are set, so you can agree a time in the chat."));
      return;
    }

    var now = B.nowIn(book.timezone);
    var ahead = typeof book.daysAhead === "number" ? book.daysAhead : 14;
    var days = B.dayList(now, Math.min(ahead, 60));

    if (!state.day) { state.day = days[0]; }

    var dayRow = el("div", "book-days");
    days.forEach(function (d) {
      var btn = el("button", "day" + (sameDay(d, state.day) ? " on" : "") +
        (B.isWeekend(d.weekday, book.weekendDays) ? " we" : ""), labelDay(d));
      btn.type = "button";
      btn.addEventListener("click", function () {
        state.day = d;
        state.slot = null;
        go(2);
      });
      dayRow.appendChild(btn);
    });
    elBody.appendChild(dayRow);

    var window_ = B.isWeekend(state.day.weekday, book.weekendDays)
      ? book.weekend : book.weekday;

    elBody.appendChild(el("p", "book-window",
      (B.isWeekend(state.day.weekday, book.weekendDays) ? "Weekend " : "Weekday ") +
      window_.start + " to " + window_.end +
      (B.parseClock(window_.end) <= B.parseClock(window_.start) ? " next morning" : "")));

    var step = typeof book.slotMinutes === "number" ? book.slotMinutes : 60;
    var lead = typeof book.leadMinutes === "number" ? book.leadMinutes : 0;
    var slots = B.buildSlots(window_.start, window_.end, step);

    var grid = el("div", "book-slots");
    var offered = 0;

    slots.forEach(function (mins) {
      if (state.day.offset === 0 && mins < now.minutes + lead) { return; }

      var btn = el("button", "slot" + (state.slot === mins ? " on" : ""),
        B.formatClock(mins));
      btn.type = "button";
      if (mins >= DAY) { btn.appendChild(el("i", null, "+1")); }

      btn.addEventListener("click", function () {
        state.slot = mins;
        go(2);
      });

      grid.appendChild(btn);
      offered += 1;
    });

    if (offered === 0) {
      grid.appendChild(el("p", "book-empty", "Nothing left today — pick another day."));
    }

    elBody.appendChild(grid);
    elBody.appendChild(el("p", "co-note",
      "Times are " + (book.timezoneLabel || "local time") +
      ". Picking one does not reserve it; it is confirmed in the chat."));
  }

  function sameDay(a, b) {
    return !!a && !!b && a.year === b.year && a.month === b.month && a.day === b.day;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function labelDay(d) {
    return DAYS[d.weekday] + " " + d.day + " " + MONTHS[d.month - 1];
  }

  /* ---------- step 3, payment ---------- */

  function paintPayment() {
    var pay = cfg().payments || {};
    var accepted = Array.isArray(pay.accepted) ? pay.accepted : [];

    if (accepted.length === 0) {
      accepted = [{ name: "PayPal", note: "" }, { name: "Paysafecard", note: "" }];
    }

    var list = el("div", "co-methods");

    accepted.forEach(function (m) {
      var btn = el("button", "co-method" + (state.method === m.name ? " on" : ""));
      btn.type = "button";
      btn.appendChild(el("strong", null, m.name));
      if (m.note) { btn.appendChild(el("span", null, m.note)); }
      btn.addEventListener("click", function () {
        state.method = m.name;
        go(3);
      });
      list.appendChild(btn);
    });

    elBody.appendChild(list);
    paintVouchers();

    var summary = el("div", "co-summary");
    summary.appendChild(row("Plan", state.plan.name + "  \u00b7  " + money(state.plan.price)));
    if (state.voucher) {
      summary.appendChild(row("Voucher",
        state.voucher.code + "  \u00b7  \u2212" + state.voucher.percent + "%"));
      summary.appendChild(row("You pay", money(cutPrice())));
    }
    summary.appendChild(row("Setup", slotText() || "agree it in the chat"));
    summary.appendChild(row("Payment", state.method || "not chosen"));
    elBody.appendChild(summary);

    elBody.appendChild(el("p", "co-note",
      "Finishing opens your delivery chat with this written in it. " +
      "You pay there, directly with me — no card details on this site."));
  }

  /* Vouchers are coins already spent at the casino desk, so they are not
     asked for by hand: the ones this account holds for this plan are
     shown, and one click puts it on the order. The server checks it again
     anyway; nothing here decides a price. */
  function paintVouchers() {
    if (!state.offers) { return; }

    var mine = state.offers.filter(function (v) {
      return v.live && !v.usedOn && v.plan === state.plan.key;
    });
    if (mine.length === 0) { return; }

    var box = el("div", "co-vouchers");
    box.appendChild(el("span", "co-vouchers-k", "Coins off"));

    mine.forEach(function (v) {
      var on = state.voucher && state.voucher.code === v.code;
      var chip = el("button", "co-voucher" + (on ? " on" : ""));
      chip.type = "button";
      chip.appendChild(el("strong", null, "\u2212" + v.percent + "%"));
      chip.appendChild(el("span", null, v.code));
      chip.addEventListener("click", function () {
        state.voucher = on ? null : v;
        go(3);
      });
      box.appendChild(chip);
    });

    elBody.appendChild(box);
  }

  function cutPrice() {
    var price = Number(state.plan.price);
    if (!state.voucher || !isFinite(price)) { return price; }
    return Math.round(price * (100 - state.voucher.percent)) / 100;
  }

  function loadVouchers() {
    state.offers = null;
    state.voucher = null;

    window.Session.api("/api/redeem").then(function (data) {
      state.offers = (data && data.vouchers) || [];
      if (state.step === 3) { go(3); }
    }).catch(function () {
      state.offers = [];
    });
  }

  function row(k, v) {
    var r = el("div", "co-row");
    r.appendChild(el("span", "k", k));
    r.appendChild(el("span", "v", v));
    return r;
  }

  function slotText() {
    if (!state.day || state.slot === null) { return ""; }
    var B = window.Booking;
    var past = state.slot >= DAY;
    return labelDay(state.day) + (past ? " night" : "") + ", " + B.formatClock(state.slot);
  }

  /* ---------- moving between steps ---------- */

  function go(step) {
    state.step = Math.max(1, Math.min(STEPS.length, step));
    say("");

    paintSteps();
    elBody.textContent = "";

    if (state.step === 1) { paintPlan(); }
    if (state.step === 2) { paintTime(); }
    if (state.step === 3) { paintPayment(); }

    elBack.style.visibility = state.step === 1 ? "hidden" : "visible";
    elNext.textContent = state.step === STEPS.length ? "Open the delivery" : "Next";
    elNext.disabled = false;
  }

  function next() {
    if (state.step === 2 && state.slot === null && booking().enabled === true) {
      say("Pick an hour, or go back and let the chat sort it.");
      return;
    }
    if (state.step === 3 && !state.method) {
      say("Pick how you want to pay.");
      return;
    }
    if (state.step < STEPS.length) { return go(state.step + 1); }
    finish();
  }

  function slotPayload() {
    if (!state.day || state.slot === null) { return null; }

    var B = window.Booking;
    var mins = state.slot;
    var d = state.day;

    // A slot past midnight belongs to the next calendar day.
    if (mins >= DAY) {
      var next_ = new Date(Date.UTC(d.year, d.month - 1, d.day + 1));
      d = {
        year: next_.getUTCFullYear(),
        month: next_.getUTCMonth() + 1,
        day: next_.getUTCDate()
      };
    }

    function p2(n) { return n < 10 ? "0" + n : String(n); }

    return {
      date: d.year + "-" + p2(d.month) + "-" + p2(d.day),
      time: B.formatClock(mins),
      label: slotText()
    };
  }

  function finish() {
    elNext.disabled = true;
    elNext.textContent = "Opening…";
    say("");

    window.Session.api("/api/orders", {
      method: "POST",
      body: {
        plan: state.plan.key,
        slot: slotPayload(),
        method: state.method,
        voucher: state.voucher ? state.voucher.code : ""
      }
    }).then(function (data) {
      hide();
      if (typeof window.onOrderOpened === "function") { window.onOrderOpened(); }
      window.Chat.open(data.order.id);
    }).catch(function (err) {
      say(err.message);
      elNext.disabled = false;
      elNext.textContent = "Open the delivery";
    });
  }

  /* ---------- open and close ---------- */

  function open(plan) {
    if (!plan || !plan.key) { return; }

    build();
    state.plan = plan;
    state.step = 1;
    state.day = null;
    state.slot = null;
    state.method = "";

    loadVouchers();

    root.classList.remove("hidden");
    document.body.classList.add("co-open");
    go(1);
  }

  function hide() {
    if (root) { root.classList.add("hidden"); }
    document.body.classList.remove("co-open");
  }

  function isOpen() {
    return !!(root && !root.classList.contains("hidden"));
  }

  window.Checkout = { open: open, hide: hide, isOpen: isOpen };
})();
