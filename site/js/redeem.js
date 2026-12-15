/* The redeem desk: coins out, a cut off a plan back.

   The server owns every number here — what a tier costs, what it takes
   off, and whether this account can afford it. This file asks, draws the
   answer, and sends one tier id when the player picks. A voucher it gets
   back is shown with its code, because the code is what the checkout
   asks for. */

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

  function money(value) {
    var symbol = cfg.currency || "€";
    return symbol + value;
  }

  var root = null;
  var elTiers = null;
  var elMine = null;
  var elSay = null;
  var busy = false;

  function say(message, kind) {
    if (!elSay) { return; }
    elSay.textContent = message || "";
    elSay.className = "rd-say" + (kind ? " " + kind : "");
  }

  function build(host) {
    root = el("div", "rd");

    var head = el("div", "rd-head");
    head.appendChild(el("span", "rd-title", "Redeem coins"));
    head.appendChild(el("span", "rd-lead",
      "Coins come off a public plan. Take a tier, get a code, use it at checkout."));
    root.appendChild(head);

    elTiers = el("div", "rd-tiers");
    root.appendChild(elTiers);

    elSay = el("p", "rd-say", "");
    root.appendChild(elSay);

    elMine = el("div", "rd-mine");
    root.appendChild(elMine);

    host.textContent = "";
    host.appendChild(root);
    host.classList.remove("hidden");
  }

  function paint(state) {
    elTiers.textContent = "";

    state.tiers.forEach(function (tier) {
      var card = el("button", "rd-tier" + (tier.affordable ? "" : " short"));
      card.type = "button";

      card.appendChild(el("span", "rd-plan", tier.planLabel));
      card.appendChild(el("strong", "rd-off", "−" + tier.percent + "%"));

      if (tier.saves !== null && tier.saves !== undefined) {
        card.appendChild(el("span", "rd-saves",
          money(tier.price) + " → " + money(Math.round((tier.price - tier.saves) * 100) / 100)));
      }

      card.appendChild(el("span", "rd-cost", Number(tier.coins).toLocaleString("en-US") + " coins"));

      card.addEventListener("click", function () { take(tier); });
      elTiers.appendChild(card);
    });

    paintMine(state);
  }

  function paintMine(state) {
    elMine.textContent = "";

    var live = state.vouchers.filter(function (v) { return v.live && !v.usedOn; });
    if (live.length === 0) { return; }

    elMine.appendChild(el("span", "rd-mine-k", "Yours"));

    live.forEach(function (v) {
      var row = el("div", "rd-code");
      row.appendChild(el("strong", null, v.code));
      row.appendChild(el("span", null, "−" + v.percent + "% " + v.planLabel));

      var copy = el("button", "rd-copy", "Copy");
      copy.type = "button";
      copy.addEventListener("click", function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(v.code).then(function () {
            copy.textContent = "Copied";
            window.setTimeout(function () { copy.textContent = "Copy"; }, 1400);
          }).catch(function () { copy.textContent = v.code; });
        } else {
          copy.textContent = v.code;
        }
      });
      row.appendChild(copy);

      elMine.appendChild(row);
    });
  }

  function take(tier) {
    if (busy) { return; }

    if (!tier.affordable) {
      return say("that one costs " + Number(tier.coins).toLocaleString("en-US") + " coins.", "bad");
    }

    busy = true;
    say("");

    window.Session.api("/api/redeem", {
      method: "POST",
      body: { tier: tier.id }
    }).then(function (data) {
      busy = false;
      paint(data.state);
      say("done — " + data.voucher.code + " takes " + data.voucher.percent +
        "% off one " + tier.planLabel + ". Use it at checkout.", "good");
      if (window.onCoinsChanged) { window.onCoinsChanged(data.state.coins); }
    }).catch(function (err) {
      busy = false;
      say(err.message, "bad");
    });
  }

  /* Drawn only for a signed-in player: there is nothing to spend and no
     wallet to spend it from otherwise. */
  function mount(host, state) {
    if (!host) { return; }

    if (state && (state.offline || (state.discordReady && !state.user))) {
      host.classList.add("hidden");
      return;
    }

    build(host);

    window.Session.api("/api/redeem").then(function (data) {
      if (!data.enabled) { host.classList.add("hidden"); return; }
      paint(data);
    }).catch(function (err) {
      say(err.message, "bad");
    });
  }

  window.Redeem = { mount: mount };
}());
