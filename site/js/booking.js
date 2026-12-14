/* Setup-time picker.

   The slot maths are pure functions on numbers, so they can be checked
   without a browser. Only mount() touches the DOM.

   Minutes are counted from midnight of the chosen day. A value of 1500 is
   01:00 the following morning, which is how a window that runs past
   midnight is represented. */

(function () {
  "use strict";

  var DAY = 1440;

  /* ---------- pure ---------- */

  // "14:00" -> 840. Anything malformed returns null rather than guessing.
  function parseClock(s) {
    if (typeof s !== "string") { return null; }
    var m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) { return null; }
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) { return null; }
    return h * 60 + min;
  }

  // 1500 -> "01:00". Values past a day wrap; the caller decides how to mark it.
  function formatClock(mins) {
    var v = ((mins % DAY) + DAY) % DAY;
    var h = Math.floor(v / 60);
    var m = v % 60;
    return (h < 10 ? "0" + h : h) + ":" + (m < 10 ? "0" + m : m);
  }

  /* Every start time in a window, inclusive of both ends.
     end <= start means the window crosses midnight. */
  function buildSlots(startClock, endClock, stepMinutes) {
    var start = parseClock(startClock);
    var end = parseClock(endClock);
    var step = typeof stepMinutes === "number" && stepMinutes > 0
      ? Math.round(stepMinutes) : 60;

    if (start === null || end === null) { return []; }
    if (end <= start) { end += DAY; }

    var out = [];
    for (var t = start; t <= end; t += step) {
      out.push(t);
      if (out.length > 96) { break; }   // a day of 15-minute slots, hard stop
    }
    return out;
  }

  function isWeekend(dayIndex, weekendDays) {
    var list = Array.isArray(weekendDays) ? weekendDays : [0, 6];
    return list.indexOf(dayIndex) !== -1;
  }

  /* ---------- clock in a named timezone ---------- */

  /* The parts of "now" as they read on a wall clock in tz. Falls back to the
     visitor's own clock if the browser cannot do the timezone, and says so
     through the returned .exact flag. */
  function nowIn(tz) {
    var d = new Date();

    if (!tz || typeof Intl === "undefined" || !Intl.DateTimeFormat) {
      return {
        year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        minutes: d.getHours() * 60 + d.getMinutes(),
        weekday: d.getDay(), exact: false
      };
    }

    try {
      var fmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", weekday: "short",
        hour12: false
      });

      var parts = {};
      fmt.formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });

      var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      var hour = parseInt(parts.hour, 10) % 24;

      return {
        year: parseInt(parts.year, 10),
        month: parseInt(parts.month, 10),
        day: parseInt(parts.day, 10),
        minutes: hour * 60 + parseInt(parts.minute, 10),
        weekday: WD[parts.weekday] === undefined ? d.getDay() : WD[parts.weekday],
        exact: true
      };
    } catch (e) {
      return {
        year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(),
        minutes: d.getHours() * 60 + d.getMinutes(),
        weekday: d.getDay(), exact: false
      };
    }
  }

  /* The next `count` calendar days starting from the given y/m/d. Dates are
     stepped with a UTC date object so no local timezone shift creeps in. */
  function dayList(start, count) {
    var out = [];
    var base = Date.UTC(start.year, start.month - 1, start.day);

    for (var i = 0; i < count; i++) {
      var d = new Date(base + i * 86400000);
      out.push({
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
        weekday: d.getUTCDay(),
        offset: i
      });
    }
    return out;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function labelDay(d) {
    return DAYS[d.weekday] + " " + d.day + " " + MONTHS[d.month - 1];
  }

  /* ---------- dom ---------- */

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = String(text); }
    return n;
  }

  /* mount(root, cfg, onChange)
     root   — the element to build inside
     cfg    — the booking block from the store config
     onChange(line) — called with the summary line whenever it changes */
  function mount(root, cfg, onChange) {
    if (!root || !cfg) { return null; }

    var step = typeof cfg.slotMinutes === "number" ? cfg.slotMinutes : 60;
    var lead = typeof cfg.leadMinutes === "number" ? cfg.leadMinutes : 0;
    var ahead = typeof cfg.daysAhead === "number" && cfg.daysAhead > 0
      ? Math.min(Math.round(cfg.daysAhead), 60) : 14;

    var now = nowIn(cfg.timezone);
    var days = dayList(now, ahead);

    var state = { day: days[0], slot: null };

    var dayRow = el("div", "book-days");
    var slotWrap = el("div", "book-slots");
    var windowLine = el("p", "book-window");
    var summary = el("div", "book-summary");
    var summaryText = el("code", "book-line", "");
    var copyBtn = el("button", "btn book-copy", "Copy");
    copyBtn.type = "button";

    summary.appendChild(summaryText);
    summary.appendChild(copyBtn);

    root.textContent = "";
    root.appendChild(dayRow);
    root.appendChild(windowLine);
    root.appendChild(slotWrap);
    root.appendChild(summary);

    if (typeof cfg.note === "string" && cfg.note.trim()) {
      root.appendChild(el("p", "book-note", cfg.note));
    }

    function windowFor(day) {
      var w = isWeekend(day.weekday, cfg.weekendDays) ? cfg.weekend : cfg.weekday;
      return w || { start: "", end: "" };
    }

    function summaryLine() {
      if (!state.slot && state.slot !== 0) { return ""; }
      var past = state.slot >= DAY;
      var dayPart = labelDay(state.day) + (past ? " night" : "");
      var tz = typeof cfg.timezoneLabel === "string" && cfg.timezoneLabel
        ? " " + cfg.timezoneLabel : "";
      return "Setup time: " + dayPart + ", " + formatClock(state.slot) + tz;
    }

    function paintSummary() {
      var line = summaryLine();
      summaryText.textContent = line || "Pick a day and a time";
      summary.classList.toggle("is-set", !!line);
      copyBtn.disabled = !line;
      if (typeof onChange === "function") { onChange(line); }
    }

    function paintSlots() {
      slotWrap.textContent = "";

      var w = windowFor(state.day);
      var slots = buildSlots(w.start, w.end, step);

      windowLine.textContent = slots.length
        ? (isWeekend(state.day.weekday, cfg.weekendDays) ? "Weekend window " : "Weekday window ") +
          w.start + " to " + w.end +
          (parseClock(w.end) <= parseClock(w.start) ? " next morning" : "")
        : "No window set for this day";

      var offered = 0;

      slots.forEach(function (mins) {
        // On today's date, drop anything already gone or too close.
        if (state.day.offset === 0 && mins < now.minutes + lead) { return; }

        var past = mins >= DAY;
        var btn = el("button", "slot", formatClock(mins));
        btn.type = "button";
        if (past) { btn.appendChild(el("i", null, "+1")); }
        if (state.slot === mins) { btn.classList.add("on"); }

        btn.addEventListener("click", function () {
          state.slot = mins;
          paintSlots();
          paintSummary();
        });

        slotWrap.appendChild(btn);
        offered += 1;
      });

      if (offered === 0) {
        slotWrap.appendChild(el("p", "book-empty", "Nothing left today — pick another day."));
      }
    }

    days.forEach(function (d) {
      var btn = el("button", "day", labelDay(d));
      btn.type = "button";
      if (d.offset === 0) { btn.classList.add("on"); }
      if (isWeekend(d.weekday, cfg.weekendDays)) { btn.classList.add("we"); }

      btn.addEventListener("click", function () {
        state.day = d;
        state.slot = null;
        var all = dayRow.querySelectorAll(".day");
        for (var i = 0; i < all.length; i++) { all[i].classList.remove("on"); }
        btn.classList.add("on");
        paintSlots();
        paintSummary();
      });

      dayRow.appendChild(btn);
    });

    copyBtn.addEventListener("click", function () {
      var line = summaryLine();
      if (!line) { return; }

      function done() {
        copyBtn.textContent = "Copied";
        window.setTimeout(function () { copyBtn.textContent = "Copy"; }, 1600);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(line).then(done, function () {
          selectLine();
        });
      } else {
        selectLine();
      }
    });

    function selectLine() {
      // No clipboard permission: select the text so one keystroke copies it.
      var range = document.createRange();
      range.selectNodeContents(summaryText);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      copyBtn.textContent = "Press Ctrl+C";
      window.setTimeout(function () { copyBtn.textContent = "Copy"; }, 2400);
    }

    paintSlots();
    paintSummary();

    return {
      line: summaryLine,
      exactClock: now.exact
    };
  }

  window.Booking = {
    mount: mount,
    buildSlots: buildSlots,
    parseClock: parseClock,
    formatClock: formatClock,
    isWeekend: isWeekend,
    nowIn: nowIn,
    dayList: dayList
  };
})();
