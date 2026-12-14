/* Signed session cookies.

   The cookie holds the Discord id, name and avatar, plus an expiry, with
   an HMAC over all of it. Nothing in it is secret, and nothing in it can
   be edited by the holder without the signature failing. */

"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const COOKIE = "haze_session";

function b64url(buf) {
  return Buffer.from(buf).toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(str) {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

/* The secret comes from the environment, or from data/secret.txt, which is
   generated once. Delete that file to sign everybody out. */
function resolveSecret(configured, dataDir) {
  if (configured) { return configured; }

  const file = path.join(dataDir, "secret.txt");
  try {
    const found = fs.readFileSync(file, "utf8").trim();
    if (found) { return found; }
  } catch (e) {
    // falls through to generating one
  }

  const made = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, made, { mode: 0o600 });
  } catch (e) {
    console.error("[sessions] could not store the secret, sessions end when " +
                  "the server restarts: " + e.message);
  }
  return made;
}

class Sessions {
  constructor(secret, days) {
    this.secret = secret;
    this.ms = (days || 30) * 86400000;
  }

  sign(payloadJson) {
    return crypto.createHmac("sha256", this.secret)
      .update(payloadJson).digest("base64")
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  create(user) {
    const payload = JSON.stringify({
      id: user.id,
      username: user.username,
      avatar: user.avatar || "",
      exp: Date.now() + this.ms
    });
    return b64url(payload) + "." + this.sign(payload);
  }

  read(value) {
    if (!value || typeof value !== "string") { return null; }

    const dot = value.lastIndexOf(".");
    if (dot <= 0) { return null; }

    const body = value.slice(0, dot);
    const sig = value.slice(dot + 1);

    let payload;
    try {
      payload = unb64url(body).toString("utf8");
    } catch (e) {
      return null;
    }

    const want = this.sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(want);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { return null; }

    let data;
    try {
      data = JSON.parse(payload);
    } catch (e) {
      return null;
    }

    if (!data || !data.id || !data.exp || Date.now() > data.exp) { return null; }
    return { id: data.id, username: data.username, avatar: data.avatar || "" };
  }

  cookie(value, secure) {
    const parts = [
      COOKIE + "=" + encodeURIComponent(value),
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=" + Math.floor(this.ms / 1000)
    ];
    if (secure) { parts.push("Secure"); }
    return parts.join("; ");
  }

  clearCookie() {
    return COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
  }
}

module.exports = {
  Sessions: Sessions,
  resolveSecret: resolveSecret,
  COOKIE: COOKIE
};
