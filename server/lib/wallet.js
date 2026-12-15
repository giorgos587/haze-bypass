/* Haze Coins: the balance behind the games, and the ledger that explains
   every coin in it.

   Coins are counters inside this site. They are not money, they do not
   leave it, and nothing here converts them back to euros. A balance only
   moves through `credit` and `debit`, and each movement writes a line that
   says who, how much, what it left behind and why — so a balance that
   looks wrong can be read back instead of argued about.

   The file is written the same way the order store writes its own: to a
   temporary name, then renamed over the real one, so a crash mid-write
   leaves the previous file whole. */

"use strict";

const fs = require("fs");
const path = require("path");

const LEDGER_PER_USER = 200;   // lines kept per wallet, oldest dropped

function nowIso() { return new Date().toISOString(); }

function newId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

class Wallet {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, "wallet.json");
    this.data = { users: {}, rounds: {} };
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, "utf8");
      const parsed = JSON.parse(raw);
      this.data = {
        users: parsed && parsed.users ? parsed.users : {},
        rounds: parsed && parsed.rounds ? parsed.rounds : {}
      };
    } catch (err) {
      if (err.code !== "ENOENT") {
        console.error("[wallet] could not read " + this.file + ": " + err.message);
      }
      this.data = { users: {}, rounds: {} };
    }
  }

  save() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error("[wallet] could not write " + this.file + ": " + err.message);
    }
  }

  /* ---------- balances ---------- */

  account(user) {
    const id = typeof user === "string" ? user : user.id;
    if (!this.data.users[id]) {
      this.data.users[id] = {
        id: id,
        username: typeof user === "string" ? "" : (user.username || ""),
        balance: 0,
        ledger: []
      };
    }
    const acc = this.data.users[id];
    if (typeof user !== "string" && user.username) { acc.username = user.username; }
    return acc;
  }

  balance(user) {
    return this.account(user).balance;
  }

  /* Coins in. Returns the new balance. A credit of zero or less is a bug
     in the caller, so it throws rather than quietly doing nothing. */
  credit(user, amount, reason) {
    const coins = Math.floor(Number(amount));
    if (!isFinite(coins) || coins <= 0) { throw new Error("credit needs a positive amount"); }

    const acc = this.account(user);
    acc.balance += coins;
    this.write(acc, coins, reason);
    this.save();
    return acc.balance;
  }

  /* Coins out. Refuses to go below zero: a balance in this file is never
     negative, so no round can be played on coins that are not there. */
  debit(user, amount, reason) {
    const coins = Math.floor(Number(amount));
    if (!isFinite(coins) || coins <= 0) { throw new Error("debit needs a positive amount"); }

    const acc = this.account(user);
    if (acc.balance < coins) { throw new Error("not enough Haze Coins"); }

    acc.balance -= coins;
    this.write(acc, -coins, reason);
    this.save();
    return acc.balance;
  }

  write(acc, delta, reason) {
    acc.ledger.push({
      id: newId("l"),
      delta: delta,
      balance: acc.balance,
      reason: String(reason || "").slice(0, 80),
      at: nowIso()
    });
    if (acc.ledger.length > LEDGER_PER_USER) {
      acc.ledger = acc.ledger.slice(-LEDGER_PER_USER);
    }
  }

  history(user, count) {
    const acc = this.account(user);
    const n = count || 12;
    return acc.ledger.slice(-n).reverse();
  }

  /* Every wallet that has ever moved, richest first. The panel's list. */
  all() {
    return Object.keys(this.data.users)
      .map((id) => this.data.users[id])
      .sort((a, b) => b.balance - a.balance)
      .map((acc) => ({
        id: acc.id,
        username: acc.username,
        balance: acc.balance,
        lastAt: acc.ledger.length ? acc.ledger[acc.ledger.length - 1].at : ""
      }));
  }

  /* ---------- vouchers ----------

     A voucher is what coins turn into: a percentage off one plan, spent
     once. The coins are gone the moment it is cut, and the voucher is
     marked the moment an order takes it, so the same code cannot pay for
     two deliveries. */

  addVoucher(user, voucher) {
    const acc = this.account(user);
    if (!acc.vouchers) { acc.vouchers = []; }
    acc.vouchers.push(voucher);
    this.save();
    return voucher;
  }

  vouchers(user) {
    const acc = this.account(user);
    return acc.vouchers ? acc.vouchers.slice() : [];
  }

  voucher(user, code) {
    const list = this.vouchers(user);
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].code === code) { return list[i]; }
    }
    return null;
  }

  /* Hands the voucher to an order, or refuses. Returns the voucher. */
  useVoucher(user, code, orderId) {
    const acc = this.account(user);
    const list = acc.vouchers || [];

    for (let i = 0; i < list.length; i += 1) {
      if (list[i].code !== code) { continue; }
      if (list[i].usedOn) { throw new Error("that voucher is already spent"); }
      list[i].usedOn = orderId;
      list[i].usedAt = nowIso();
      this.save();
      return list[i];
    }

    throw new Error("no such voucher on this account");
  }

  /* ---------- the round in play ----------

     A round lives on disk, not in memory, because the stake is taken the
     moment it starts: a restart in the middle of one would otherwise eat
     the coins and leave the player with nothing to cash out. */

  round(user) {
    const id = typeof user === "string" ? user : user.id;
    return this.data.rounds[id] || null;
  }

  setRound(user, round) {
    const id = typeof user === "string" ? user : user.id;
    this.data.rounds[id] = round;
    this.save();
    return round;
  }

  clearRound(user) {
    const id = typeof user === "string" ? user : user.id;
    delete this.data.rounds[id];
    this.save();
  }
}

module.exports = { Wallet: Wallet };
