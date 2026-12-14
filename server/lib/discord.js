/* The Discord OAuth2 side: send them to Discord, take the code back,
   exchange it for a token, read who they are, and forget the token.

   Only the identify scope is asked for, so this learns a user id, a name
   and an avatar. Nothing is posted to Discord and no server is joined. */

"use strict";

const crypto = require("crypto");

const AUTHORIZE = "https://discord.com/api/oauth2/authorize";
const TOKEN = "https://discord.com/api/oauth2/token";
const ME = "https://discord.com/api/v10/users/@me";

function configured(cfg) {
  return !!(cfg.discord.clientId && cfg.discord.clientSecret);
}

function newState() {
  return crypto.randomBytes(16).toString("hex");
}

function authorizeUrl(cfg, state) {
  const q = new URLSearchParams({
    client_id: cfg.discord.clientId,
    redirect_uri: cfg.discord.redirectUri,
    response_type: "code",
    scope: cfg.discord.scope,
    state: state,
    prompt: "none"
  });
  return AUTHORIZE + "?" + q.toString();
}

async function exchangeCode(cfg, code) {
  const body = new URLSearchParams({
    client_id: cfg.discord.clientId,
    client_secret: cfg.discord.clientSecret,
    grant_type: "authorization_code",
    code: code,
    redirect_uri: cfg.discord.redirectUri
  });

  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error("token exchange failed (" + res.status + ") " + text.slice(0, 200));
  }

  const data = await res.json();
  if (!data || !data.access_token) { throw new Error("no access token returned"); }
  return data.access_token;
}

async function fetchUser(token) {
  const res = await fetch(ME, { headers: { Authorization: "Bearer " + token } });

  if (!res.ok) {
    throw new Error("could not read the Discord profile (" + res.status + ")");
  }

  const u = await res.json();
  if (!u || !u.id) { throw new Error("the Discord profile came back empty"); }

  return {
    id: String(u.id),
    username: u.global_name || u.username || ("user" + u.discriminator || ""),
    avatar: avatarUrl(u)
  };
}

function avatarUrl(u) {
  if (u.avatar) {
    const ext = String(u.avatar).startsWith("a_") ? "gif" : "png";
    return "https://cdn.discordapp.com/avatars/" + u.id + "/" + u.avatar + "." + ext + "?size=64";
  }
  // The default set, picked the way Discord does it for the new name system.
  let index = 0;
  try {
    index = Number((BigInt(u.id) >> 22n) % 6n);
  } catch (e) {
    index = 0;
  }
  return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
}

module.exports = {
  configured: configured,
  newState: newState,
  authorizeUrl: authorizeUrl,
  exchangeCode: exchangeCode,
  fetchUser: fetchUser,
  avatarUrl: avatarUrl
};
