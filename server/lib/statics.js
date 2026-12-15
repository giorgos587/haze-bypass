/* The site, held in memory.

   Under a flood the page itself is what gets asked for, thousands of
   times a second, and the slow part is not the network: it is opening a
   file, reading it off the disk and compressing it, over and over, for
   bytes that have not changed since the deploy.

   So each file is read once, gzipped once, and kept. After that a request
   for it is a map lookup and a write — no disk, no compression, no
   garbage. A fingerprint goes out with it, so a browser that already has
   the file is answered with 304 and no body at all, which is the cheapest
   possible reply.

   The cache checks the file's timestamp before serving, so editing a file
   on a running server still shows up: it costs one stat per request,
   which is a thousand times less than the read it replaces. */

"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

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

/* Worth compressing: text. A webp or a png is already packed, and
   gzipping it again spends processor time to make it bigger. */
const PACK = [".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".map"];

class Statics {
  constructor(root, options) {
    const opt = options || {};
    this.root = root;
    this.maxBytes = opt.maxBytes || 64 * 1024 * 1024;   // the whole cache
    this.maxFileBytes = opt.maxFileBytes || 8 * 1024 * 1024;
    this.held = new Map();
    this.bytes = 0;
    this.hits = 0;
    this.misses = 0;
  }

  /* Inside the site folder, and nothing above it. A request is a URL, so
     it is decoded first and then checked, not the other way round. */
  resolve(urlPath) {
    let name;
    try { name = decodeURIComponent(urlPath.split("?")[0]); }
    catch (e) { return null; }

    if (name.indexOf("\0") !== -1) { return null; }
    if (name === "/" || name === "") { name = "/index.html"; }

    const full = path.join(this.root, path.normalize(name));
    const inside = full === this.root || full.indexOf(this.root + path.sep) === 0;
    if (!inside) { return null; }

    return full;
  }

  load(file) {
    let stat;
    try { stat = fs.statSync(file); } catch (e) { return null; }

    if (stat.isDirectory()) { return this.load(path.join(file, "index.html")); }
    if (!stat.isFile()) { return null; }

    const held = this.held.get(file);
    if (held && held.mtime === stat.mtimeMs && held.size === stat.size) {
      this.hits += 1;
      return held;
    }

    if (stat.size > this.maxFileBytes) { return { tooBig: true, file: file, stat: stat }; }

    let body;
    try { body = fs.readFileSync(file); } catch (e) { return null; }

    const ext = path.extname(file).toLowerCase();
    const entry = {
      file: file,
      type: MIME[ext] || "application/octet-stream",
      body: body,
      gzip: PACK.indexOf(ext) !== -1 && body.length > 512
        ? zlib.gzipSync(body, { level: 6 })
        : null,
      tag: '"' + crypto.createHash("sha1").update(body).digest("hex").slice(0, 16) + '"',
      mtime: stat.mtimeMs,
      size: stat.size
    };

    if (held) { this.bytes -= held.body.length + (held.gzip ? held.gzip.length : 0); }

    /* A cache that grows without end is its own denial of service. Past
       the ceiling the oldest entries go. */
    this.bytes += entry.body.length + (entry.gzip ? entry.gzip.length : 0);
    while (this.bytes > this.maxBytes && this.held.size > 0) {
      const oldest = this.held.keys().next().value;
      const gone = this.held.get(oldest);
      this.bytes -= gone.body.length + (gone.gzip ? gone.gzip.length : 0);
      this.held.delete(oldest);
    }

    this.held.set(file, entry);
    this.misses += 1;
    return entry;
  }

  /* Serves the file, or returns false so the caller can answer 404. */
  serve(req, res, urlPath) {
    const file = this.resolve(urlPath);
    if (!file) { return false; }

    const entry = this.load(file);
    if (!entry) { return false; }
    if (entry.tooBig) { return "stream"; }

    const headers = {
      "Content-Type": entry.type,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ETag: entry.tag,
      Vary: "Accept-Encoding"
    };

    /* The browser already has it: thirty-odd bytes instead of the file. */
    if (req.headers["if-none-match"] === entry.tag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }

    const wants = String(req.headers["accept-encoding"] || "");
    if (entry.gzip && wants.indexOf("gzip") !== -1) {
      headers["Content-Encoding"] = "gzip";
      headers["Content-Length"] = entry.gzip.length;
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : entry.gzip);
      return true;
    }

    headers["Content-Length"] = entry.body.length;
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : entry.body);
    return true;
  }

  /* Reads the whole site in at startup, so the first visitor after a
     deploy is not the one who pays for it. */
  warm() {
    const walk = (dir) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }

      entries.forEach((item) => {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) { return walk(full); }
        if (item.isFile()) { this.load(full); }
      });
    };

    walk(this.root);
    return this.stats();
  }

  stats() {
    return {
      files: this.held.size,
      bytes: this.bytes,
      hits: this.hits,
      misses: this.misses
    };
  }
}

module.exports = { Statics: Statics };
