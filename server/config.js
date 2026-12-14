/* Everything the server needs that is not code.

   Nothing secret is written in this file. The three Discord values and the
   session secret are read from the environment, so they live in your shell
   or in server/.env.cmd, not in the repository.

   Unset values do not stop the server: it starts, serves the site, and
   refuses only the part that needs them, saying so in one line. */

"use strict";

const path = require("path");

function list(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const port = Number(process.env.PORT || 8700);

module.exports = {
  port: port,

  // Where the public site lives, and where orders and messages are written.
  //
  // On Railway (or any host that rebuilds the filesystem on deploy) set
  // DATA_DIR to a mounted volume, /data for example. Left unset it writes
  // beside the code, which is right on your own machine and wrong on a
  // host: there it is wiped every time you push.
  siteDir: path.join(__dirname, "..", "site"),
  dataDir: process.env.DATA_DIR || path.join(__dirname, "data"),

  // From the Discord developer portal, your application → OAuth2.
  // The redirect must be listed there exactly as it is written here.
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID || "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
    redirectUri: process.env.DISCORD_REDIRECT_URI ||
      ("http://localhost:" + port + "/auth/discord/callback"),
    scope: "identify"
  },

  // Discord user ids that get the panel. Yours goes here, comma separated.
  // Developer Mode on in Discord, right click yourself, Copy User ID.
  adminIds: list(process.env.ADMIN_DISCORD_IDS),

  // Left empty, a secret is generated once and kept in data/secret.txt.
  // Changing it signs everyone out, which is the way to end every session.
  sessionSecret: process.env.SESSION_SECRET || "",

  // How long a sign-in lasts, in days.
  sessionDays: 30,

  /* The plans a buyer can order. The price is fixed here and never read
     from the browser, so a buyer cannot send their own number.
     [prices from the Discord plan posts | public 40 / 20, private 60] */
  plans: {
    lifetime: { label: "Lifetime", group: "Public", price: 40 },
    month: { label: "1 Month", group: "Public", price: 20 },
    private: { label: "Lifetime private", group: "Private", price: 60 }
  },

  // What a buyer may pick at checkout. Anything else is refused.
  methods: ["PayPal", "Paysafecard"],

  // Order states. Revenue counts the two in `earning`.
  statuses: ["open", "paid", "delivered", "cancelled"],
  earning: ["paid", "delivered"],

  // Pictures in the chat: proof of a paysafecard code or a transfer.
  // Only these three types are written, and only up to this many bytes.
  maxPictureBytes: 6 * 1024 * 1024,
  pictureTypes: ["image/png", "image/jpeg", "image/webp"],

  // Chat limits, per message and per minute, so one buyer cannot flood it.
  maxMessageChars: 2000,
  maxMessagesPerMinute: 30,

  // An order a buyer may open while they already have one unfinished.
  maxOpenOrdersPerUser: 3
};
