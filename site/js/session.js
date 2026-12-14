/* Who is signed in, asked once per page and shared from there.

   Every page that needs the answer calls Session.load(). The result is
   cached, so the header, the Buy buttons and the chat all read the same
   one without three requests. */

(function () {
  "use strict";

  var cache = null;
  var waiting = [];
  var asked = false;

  function load(done) {
    if (cache) { return done(cache); }

    waiting.push(done);
    if (asked) { return; }
    asked = true;

    fetch("/api/me", { credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(function (data) { settle(data); })
      .catch(function () {
        // No server behind the page: treat it as signed out rather than
        // leaving the buttons in limbo.
        settle({ user: null, discordReady: false, plans: {}, offline: true });
      });
  }

  function settle(data) {
    cache = data || { user: null, discordReady: false, plans: {} };
    var list = waiting;
    waiting = [];
    list.forEach(function (fn) { fn(cache); });
  }

  function user() { return cache && cache.user ? cache.user : null; }

  function isAdmin() { return !!(user() && user().isAdmin); }

  function login() { window.location.href = "/auth/discord"; }

  function logout(done) {
    fetch("/api/logout", { method: "POST", credentials: "same-origin" })
      .then(function () {
        cache = null;
        asked = false;
        if (typeof done === "function") { done(); }
      })
      .catch(function () {
        if (typeof done === "function") { done(); }
      });
  }

  /* POST or GET against the API with the session cookie attached. Resolves
     with the parsed body; rejects with an Error carrying the server's own
     message, which is always safe to show. */
  function api(path, options) {
    var opts = options || {};
    var init = {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: {}
    };

    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }

    return fetch(path, init).then(function (r) {
      return r.text().then(function (text) {
        var data = {};
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = { error: text }; }
        }
        if (!r.ok) {
          var err = new Error(data.error || ("request failed (" + r.status + ")"));
          err.status = r.status;
          throw err;
        }
        return data;
      });
    });
  }

  window.Session = {
    load: load,
    user: user,
    isAdmin: isAdmin,
    login: login,
    logout: logout,
    api: api
  };
})();
