/* The whole record: orders and their messages, in one JSON file.

   Written by rename, so a crash mid-write leaves the old file intact
   rather than half a new one. Everything is held in memory as well, which
   is fine at this size and keeps every read instant. */

"use strict";

const fs = require("fs");
const path = require("path");

function nowIso() { return new Date().toISOString(); }

function newId(prefix) {
  return prefix + Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, "store.json");
    this.data = { orders: [], version: 1 };
    this.writing = false;
    this.again = false;
    this.load();
  }

  load() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
    } catch (e) {
      // a failure here surfaces on the first write, with a real message
    }

    let raw;
    try {
      raw = fs.readFileSync(this.file, "utf8");
    } catch (e) {
      return;                                   // first run, nothing yet
    }

    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.orders)) {
        this.data = { orders: parsed.orders, version: parsed.version || 1 };
      }
    } catch (e) {
      // Keep the unreadable file rather than overwriting someone's month.
      const backup = this.file + ".broken-" + Date.now();
      try { fs.renameSync(this.file, backup); } catch (e2) { /* nothing else to try */ }
      console.error("[store] store.json was unreadable, kept at " + backup);
    }
  }

  save() {
    if (this.writing) { this.again = true; return; }
    this.writing = true;

    const tmp = this.file + ".tmp";
    const body = JSON.stringify(this.data, null, 2);

    fs.writeFile(tmp, body, (err) => {
      if (err) {
        this.writing = false;
        console.error("[store] could not write: " + err.message);
        return;
      }
      fs.rename(tmp, this.file, (err2) => {
        this.writing = false;
        if (err2) { console.error("[store] could not replace: " + err2.message); }
        if (this.again) { this.again = false; this.save(); }
      });
    });
  }

  /* ---------- orders ---------- */

  createOrder(user, plan, planKey, slot) {
    const order = {
      id: newId("o"),
      userId: user.id,
      user: { id: user.id, username: user.username, avatar: user.avatar || "" },
      planKey: planKey,
      plan: plan.label,
      price: plan.price,
      method: "",
      status: "open",
      slot: slot || null,
      note: "",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lastMessageAt: null,
      unreadForStaff: 0,
      unreadForBuyer: 0,
      messages: []
    };
    this.data.orders.push(order);
    this.save();
    return order;
  }

  order(id) {
    for (const o of this.data.orders) {
      if (o.id === id) { return o; }
    }
    return null;
  }

  ordersOf(userId) {
    return this.data.orders.filter((o) => o.userId === userId);
  }

  allOrders() {
    return this.data.orders.slice();
  }

  openCountFor(userId) {
    return this.data.orders.filter(
      (o) => o.userId === userId && (o.status === "open" || o.status === "paid")
    ).length;
  }

  updateOrder(id, patch, allowed) {
    const order = this.order(id);
    if (!order) { return null; }

    Object.keys(patch).forEach((key) => {
      if (allowed.indexOf(key) === -1) { return; }
      order[key] = patch[key];
    });

    order.updatedAt = nowIso();
    this.save();
    return order;
  }

  /* ---------- messages ---------- */

  addMessage(order, author, text, fromStaff, picture) {
    const message = {
      id: newId("m"),
      orderId: order.id,
      userId: author.id,
      username: author.username,
      avatar: author.avatar || "",
      staff: !!fromStaff,
      text: text,
      /* A picture is the stored file's name and its type, nothing more.
         The bytes live beside the store, not inside it. */
      picture: picture ? { file: picture.file, type: picture.type } : null,
      at: nowIso()
    };

    order.messages.push(message);
    order.lastMessageAt = message.at;
    order.updatedAt = message.at;

    if (fromStaff) {
      order.unreadForBuyer += 1;
    } else {
      order.unreadForStaff += 1;
    }

    // Keep a thread from growing without limit; the oldest go first.
    if (order.messages.length > 500) {
      order.messages = order.messages.slice(-500);
    }

    this.save();
    return message;
  }

  markRead(order, forStaff) {
    if (forStaff) {
      order.unreadForStaff = 0;
    } else {
      order.unreadForBuyer = 0;
    }
    this.save();
  }

  /* How many messages this user sent in the last minute, across all orders. */
  recentMessageCount(userId) {
    const cutoff = Date.now() - 60000;
    let count = 0;
    this.data.orders.forEach((o) => {
      o.messages.forEach((m) => {
        if (m.userId === userId && Date.parse(m.at) >= cutoff) { count += 1; }
      });
    });
    return count;
  }
}

module.exports = { Store: Store, newId: newId, nowIso: nowIso };
