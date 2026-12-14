/* Falling snow on a canvas. No dependencies.
   window.Snow.init(canvas, density) starts it; returns a stop function.
   Does nothing when the visitor asks for reduced motion. */

(function () {
  "use strict";

  function prefersReducedMotion() {
    return typeof window.matchMedia === "function" &&
           window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function makeFlake(w, h, seeded) {
    var depth = Math.random();            // 0 = far, 1 = near
    return {
      x: Math.random() * w,
      y: seeded ? Math.random() * h : -10 - Math.random() * 60,
      r: 0.7 + depth * 2.1,
      speed: 14 + depth * 36,             // pixels per second
      drift: (Math.random() - 0.5) * 22,  // horizontal pixels per second
      phase: Math.random() * Math.PI * 2,
      wobble: 0.3 + Math.random() * 0.9,
      alpha: 0.26 + depth * 0.46
    };
  }

  function init(canvas, density) {
    if (!canvas || !canvas.getContext || prefersReducedMotion()) {
      return function () {};
    }

    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0;
    var h = 0;
    var flakes = [];
    var raf = 0;
    var last = 0;
    var running = true;

    var base = typeof density === "number" && density > 0 ? density : 70;

    function count() {
      var scaled = Math.round(base * (w / 1920));
      if (scaled < 18) { return 18; }
      if (scaled > 240) { return 240; }
      return scaled;
    }

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var want = count();
      while (flakes.length < want) { flakes.push(makeFlake(w, h, true)); }
      if (flakes.length > want) { flakes.length = want; }
    }

    function step(now) {
      if (!running) { return; }

      var dt = last ? (now - last) / 1000 : 0;
      last = now;
      if (dt > 0.12) { dt = 0.12; }   // tab was backgrounded; do not teleport

      ctx.clearRect(0, 0, w, h);

      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];

        f.phase += dt * f.wobble;
        f.y += f.speed * dt;
        f.x += (f.drift + Math.sin(f.phase) * 10) * dt;

        if (f.y - f.r > h) {
          flakes[i] = makeFlake(w, h, false);
          continue;
        }
        if (f.x < -12) { f.x = w + 12; }
        if (f.x > w + 12) { f.x = -12; }

        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = "#dbe8f2";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      raf = window.requestAnimationFrame(step);
    }

    function onVisibility() {
      if (document.hidden) {
        last = 0;
      }
    }

    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    raf = window.requestAnimationFrame(step);

    return function stop() {
      running = false;
      if (raf) { window.cancelAnimationFrame(raf); }
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      ctx.clearRect(0, 0, w, h);
    };
  }

  window.Snow = { init: init, prefersReducedMotion: prefersReducedMotion };
})();
