/* Request and response helpers, and the static file server for site/.
   Written against node's own http module so the project installs nothing. */

"use strict";

const fs = require("fs");
const path = require("path");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8"
};

function send(res, status, body, headers) {
  const head = Object.assign({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  }, headers || {});
  res.writeHead(status, head);
  res.end(body);
}

function json(res, status, obj) {
  send(res, status, JSON.stringify(obj), {
    "Content-Type": "application/json; charset=utf-8"
  });
}

function fail(res, status, message) {
  json(res, status, { error: message });
}

/* Reads a JSON body, refusing anything oversized or malformed rather than
   guessing at it. Calls back (err, value). */
function readJson(req, limit, done) {
  let size = 0;
  const chunks = [];
  let finished = false;

  function end(err, value) {
    if (finished) { return; }
    finished = true;
    done(err, value);
  }

  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > limit) {
      end(new Error("body too large"));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on("error", () => end(new Error("read failed")));

  req.on("end", () => {
    if (chunks.length === 0) { return end(null, {}); }
    try {
      end(null, JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch (e) {
      end(new Error("body is not valid JSON"));
    }
  });
}

/* A POST from another site would arrive with a foreign Origin. The session
   cookie is SameSite=Lax, which already blocks most of it; this closes the
   rest without needing a token in every form. */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) { return true; }          // not sent by same-origin GETs and some clients
  const host = req.headers.host;
  if (!host) { return false; }
  try {
    return new URL(origin).host === host;
  } catch (e) {
    return false;
  }
}

function safeJoin(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0]);
  } catch (e) {
    return null;                          // a broken percent escape, not a path
  }
  const rel = decoded.replace(/^\/+/, "");
  const full = path.join(root, rel);
  const normalRoot = path.resolve(root) + path.sep;
  const normalFull = path.resolve(full);
  if (normalFull !== path.resolve(root) && !normalFull.startsWith(normalRoot)) {
    return null;                          // climbed out of the site folder
  }
  return normalFull;
}

function serveStatic(req, res, root, done) {
  let target = safeJoin(root, req.url);
  if (!target) { return done(); }

  fs.stat(target, (err, stat) => {
    if (!err && stat.isDirectory()) {
      target = path.join(target, "index.html");
      fs.stat(target, (err2, stat2) => {
        if (err2 || !stat2.isFile()) { return done(); }
        stream(target, stat2);
      });
      return;
    }
    if (err || !stat.isFile()) { return done(); }
    stream(target, stat);
  });

  function stream(file, stat) {
    const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });
    const rs = fs.createReadStream(file);
    rs.on("error", () => res.destroy());
    rs.pipe(res);
  }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) { return out; }
  raw.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i === -1) { return; }
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) { out[k] = decodeURIComponent(v); }
  });
  return out;
}

module.exports = {
  send: send,
  json: json,
  fail: fail,
  readJson: readJson,
  sameOrigin: sameOrigin,
  serveStatic: serveStatic,
  parseCookies: parseCookies,
  safeJoin: safeJoin
};
