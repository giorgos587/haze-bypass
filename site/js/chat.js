/* The delivery drawer: one open order, its messages, and the box to write
   in. The same component serves the buyer on the site and the operator in
   the panel; the only difference is that an admin also gets the status
   controls.

   Messages arrive over a server-sent event stream, so nothing polls. */

(function () {
  "use strict";

  var root = null;        // the drawer element
  var elTitle = null;
  var elMeta = null;
  var elList = null;
  var elInput = null;
  var elSend = null;
  var elFile = null;
  var elClip = null;
  var elStatus = null;    // admin status row, empty for a buyer
  var elError = null;
  var isAdminView = false;

  var current = null;     // the order being shown
  var source = null;      // EventSource
  var seen = {};          // message ids already on screen
  var onChange = null;    // called when an order changes, for the lists

  var STATUS = ["open", "paid", "delivered", "cancelled"];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = String(text); }
    return n;
  }

  function build() {
    if (root) { return; }

    root = el("div", "chat hidden");

    var head = el("div", "chat-head");
    elTitle = el("strong", "chat-title", "Delivery");
    elMeta = el("span", "chat-meta", "");
    var close = el("button", "chat-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.addEventListener("click", hide);

    head.appendChild(elTitle);
    head.appendChild(elMeta);
    head.appendChild(close);

    elStatus = el("div", "chat-status hidden");
    elList = el("div", "chat-list");
    elError = el("p", "chat-error hidden");

    var foot = el("form", "chat-foot");
    elInput = document.createElement("textarea");
    elInput.className = "chat-input";
    elInput.rows = 1;
    elInput.placeholder = "Write here";
    elInput.maxLength = 2000;

    elSend = el("button", "btn btn-primary chat-send", "Send");
    elSend.type = "submit";

    /* The way a paysafecard slip or a transfer screen gets into the thread.
       The input itself stays hidden; the clip is what they click. */
    elFile = document.createElement("input");
    elFile.type = "file";
    elFile.className = "chat-file";
    elFile.accept = "image/png,image/jpeg,image/webp";

    elClip = el("button", "chat-clip", "\uD83D\uDCCE");
    elClip.type = "button";
    elClip.title = "Send a picture";
    elClip.addEventListener("click", function () { elFile.click(); });

    elFile.addEventListener("change", function () {
      if (elFile.files && elFile.files[0]) { sendPicture(elFile.files[0]); }
      elFile.value = "";
    });

    foot.appendChild(elClip);
    foot.appendChild(elFile);
    foot.appendChild(elInput);
    foot.appendChild(elSend);

    foot.addEventListener("submit", function (e) {
      e.preventDefault();
      send();
    });

    elInput.addEventListener("paste", function (e) {
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) { return; }
      for (var i = 0; i < items.length; i += 1) {
        if (items[i].type && items[i].type.indexOf("image/") === 0) {
          var file = items[i].getAsFile();
          if (file) { e.preventDefault(); sendPicture(file); }
          return;
        }
      }
    });

    elInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });

    root.appendChild(head);
    root.appendChild(elStatus);
    root.appendChild(elList);
    root.appendChild(elError);
    root.appendChild(foot);

    document.body.appendChild(root);
  }

  function say(message) {
    if (!elError) { return; }
    elError.textContent = message || "";
    elError.classList.toggle("hidden", !message);
  }

  function prettyWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return ""; }
    var hh = d.getHours() < 10 ? "0" + d.getHours() : d.getHours();
    var mm = d.getMinutes() < 10 ? "0" + d.getMinutes() : d.getMinutes();
    return hh + ":" + mm;
  }

  function bubble(m) {
    var row = el("div", "msg" + (m.staff ? " staff" : ""));

    var img = document.createElement("img");
    img.className = "msg-avatar";
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.src = m.avatar || "";
    img.addEventListener("error", function () { img.classList.add("broken"); });

    var body = el("div", "msg-body");
    var top = el("div", "msg-top");
    top.appendChild(el("span", "msg-name", m.username || "user"));
    if (m.staff) { top.appendChild(el("span", "msg-tag", "seller")); }
    top.appendChild(el("span", "msg-when", prettyWhen(m.at)));

    body.appendChild(top);
    if (m.text) { body.appendChild(el("p", "msg-text", m.text)); }

    if (m.picture && m.picture.file) {
      var shot = document.createElement("img");
      shot.className = "msg-shot";
      shot.alt = "picture sent in this delivery";
      shot.loading = "lazy";
      shot.src = "/api/orders/" + m.orderId + "/pictures/" + m.picture.file;
      shot.addEventListener("click", function () { window.open(shot.src, "_blank", "noopener"); });
      shot.addEventListener("error", function () {
        shot.parentNode && shot.parentNode.replaceChild(
          el("p", "msg-text", "the picture could not be loaded"), shot);
      });
      body.appendChild(shot);
    }

    row.appendChild(img);
    row.appendChild(body);
    return row;
  }

  function append(m) {
    if (!m || seen[m.id]) { return; }
    seen[m.id] = true;
    elList.appendChild(bubble(m));
    elList.scrollTop = elList.scrollHeight;
  }

  function paintMeta(order) {
    var bits = [order.plan, "€" + order.price, order.status];
    if (order.slot && order.slot.date) {
      bits.push(order.slot.date + " " + order.slot.time);
    }
    elMeta.textContent = bits.join("  ·  ");
  }

  function paintStatusRow(order, isAdmin) {
    elStatus.textContent = "";
    elStatus.classList.remove("hidden");

    if (!isAdmin) { return paintBuyerRow(order); }

    STATUS.forEach(function (s) {
      var b = el("button", "chat-st" + (order.status === s ? " on" : ""), s);
      b.type = "button";
      b.addEventListener("click", function () {
        window.Session.api("/api/orders/" + order.id, {
          method: "PATCH",
          body: { status: s }
        }).then(function (data) {
          current = Object.assign(current, data.order);
          paintMeta(current);
          paintStatusRow(current, true);
          if (typeof onChange === "function") { onChange(current); }
        }).catch(function (err) { say(err.message); });
      });
      elStatus.appendChild(b);
    });

    var methods = ["PayPal", "Paysafecard"];
    methods.forEach(function (m) {
      var b = el("button", "chat-st alt" + (order.method === m ? " on" : ""), m);
      b.type = "button";
      b.addEventListener("click", function () {
        window.Session.api("/api/orders/" + order.id, {
          method: "PATCH",
          body: { method: order.method === m ? "" : m }
        }).then(function (data) {
          current = Object.assign(current, data.order);
          paintMeta(current);
          paintStatusRow(current, true);
          if (typeof onChange === "function") { onChange(current); }
        }).catch(function (err) { say(err.message); });
      });
      elStatus.appendChild(b);
    });
  }

  /* What the buyer gets instead of the seller's status buttons: the state
     of the delivery, and while it is still open, the way out of it. The
     button asks once, because a closed delivery does not reopen. */
  function paintBuyerRow(order) {
    if (order.status !== "open") {
      elStatus.appendChild(el("span", "chat-state", "this delivery is " + order.status));
      return;
    }

    var line = el("span", "chat-state", "delivery open");
    elStatus.appendChild(line);

    var drop = el("button", "chat-st danger", "Close this order");
    drop.type = "button";

    drop.addEventListener("click", function () {
      if (drop.classList.contains("armed")) { return doCancel(order, drop); }

      drop.classList.add("armed");
      drop.textContent = "Sure? this cannot be undone";

      window.setTimeout(function () {
        if (!drop.parentNode) { return; }
        drop.classList.remove("armed");
        drop.textContent = "Close this order";
      }, 6000);
    });

    elStatus.appendChild(drop);
  }

  function doCancel(order, drop) {
    drop.disabled = true;
    drop.textContent = "closing\u2026";
    say("");

    window.Session.api("/api/orders/" + order.id + "/cancel", {
      method: "POST",
      body: {}
    }).then(function (data) {
      current = Object.assign(current, data.order);
      paintMeta(current);
      paintStatusRow(current, false);
      if (typeof onChange === "function") { onChange(current); }
    }).catch(function (err) {
      drop.disabled = false;
      drop.classList.remove("armed");
      drop.textContent = "Close this order";
      say(err.message);
    });
  }

  function listen(orderId) {
    stopListening();
    if (!window.EventSource) { return; }

    source = new EventSource("/api/orders/" + orderId + "/stream");

    source.addEventListener("message", function (e) {
      try { append(JSON.parse(e.data)); } catch (err) { /* malformed frame */ }
    });

    source.addEventListener("status", function (e) {
      try {
        var patch = JSON.parse(e.data);
        if (current) {
          current.status = patch.status;
          current.price = patch.price;
          current.method = patch.method;
          paintMeta(current);
          /* The seller closing or paying a delivery changes what the buyer
             may still do with it, so the row under the title is redrawn. */
          if (!isAdminView) { paintStatusRow(current, false); }
        }
      } catch (err) { /* malformed frame */ }
    });

    source.addEventListener("error", function () {
      // EventSource reconnects on its own; nothing to repair here.
    });
  }

  function stopListening() {
    if (source) {
      source.close();
      source = null;
    }
  }

  function send() {
    var text = elInput.value.trim();
    if (!text || !current) { return; }

    elSend.disabled = true;
    say("");

    window.Session.api("/api/orders/" + current.id + "/messages", {
      method: "POST",
      body: { text: text }
    }).then(function (data) {
      elInput.value = "";
      append(data.message);         // shown at once, the stream may echo it
      elSend.disabled = false;
      elInput.focus();
    }).catch(function (err) {
      say(err.message);
      elSend.disabled = false;
    });
  }

  /* The bytes go up raw with the type the browser read off the file; the
     server reads the first bytes itself and refuses anything that is not a
     picture, so nothing here is trusted on the other side. The text box, if
     it has something in it, rides along as the caption. */
  function sendPicture(file) {
    if (!current || !file) { return; }

    if (file.size > 6 * 1024 * 1024) {
      say("that picture is over 6 MB — take a smaller shot or crop it");
      return;
    }

    var caption = elInput.value.trim().slice(0, 200);
    var waiting = el("p", "chat-upload", "sending the picture\u2026");
    elList.appendChild(waiting);
    elList.scrollTop = elList.scrollHeight;

    elClip.disabled = true;
    elSend.disabled = true;
    say("");

    var done = function () {
      elClip.disabled = false;
      elSend.disabled = false;
      if (waiting.parentNode) { waiting.parentNode.removeChild(waiting); }
    };

    fetch("/api/orders/" + current.id + "/pictures", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Caption": caption.replace(/[^\x20-\x7e]/g, "")
      },
      body: file
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) { throw new Error(data.error || "the upload was refused"); }
        return data;
      });
    }).then(function (data) {
      done();
      if (caption) { elInput.value = ""; }
      append(data.message);
    }).catch(function (err) {
      done();
      say(err.message);
    });
  }

  /* open(orderId, options)
     options.onChange — called with the order whenever its status moves */
  function open(orderId, options) {
    build();
    say("");
    seen = {};
    elList.textContent = "";
    onChange = options && options.onChange ? options.onChange : null;

    root.classList.remove("hidden");
    document.body.classList.add("chat-open");

    window.Session.api("/api/orders/" + orderId).then(function (data) {
      current = data.order;
      elTitle.textContent = data.isAdmin
        ? (current.user ? current.user.username : "Delivery")
        : "Delivery";
      paintMeta(current);
      isAdminView = !!data.isAdmin;
      paintStatusRow(current, data.isAdmin);

      (current.messages || []).forEach(append);

      if (!current.messages || current.messages.length === 0) {
        elList.appendChild(el("p", "chat-empty",
          data.isAdmin
            ? "Nothing written yet."
            : "Write what you need here. Your order is open."));
      }

      listen(current.id);
      elInput.focus();
    }).catch(function (err) {
      say(err.message);
    });
  }

  function hide() {
    stopListening();
    current = null;
    if (root) { root.classList.add("hidden"); }
    document.body.classList.remove("chat-open");
  }

  function isOpen() {
    return !!(root && !root.classList.contains("hidden"));
  }

  window.Chat = {
    open: open,
    hide: hide,
    isOpen: isOpen,
    current: function () { return current; }
  };
})();
