/*
 * Victis Sleep: the sleep log, its free patterns and the one backup file, in plain code on the phone. No AI.
 *
 * A night is { id, date, bedtime, wake, hours, quality, wakings, worries, mix, dreamId, created }:
 *   date      the morning you woke (YYYY-MM-DD)
 *   bedtime   when the night started, wake when it ended (both ms)
 *   hours     sleep hours (worked out from bedtime and wake, or typed)
 *   quality   1 to 10, wakings 0 and up (either may be left empty)
 *   worries   the note written while winding down; mix the sounds that played
 *   dreamId   the dream saved that morning, when there was one (the dream has nightId back)
 */
(function (root) {
  "use strict";

  var DAY = 86400000;
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(ms) {
    var d = new Date(ms);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function hm(ms) {
    var d = new Date(ms);
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  /** "22:30" on the evening before `wakeDay`, or the same morning for times before noon, as ms. */
  function atTime(text, baseMs, evening) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(text || "").trim());
    if (!m) return null;
    var d = new Date(baseMs);
    d.setHours(+m[1], +m[2], 0, 0);
    if (evening && +m[1] >= 12) d.setTime(d.getTime() - DAY);
    return d.getTime();
  }
  function hoursBetween(bed, wake) {
    if (!bed || !wake || wake <= bed) return null;
    var h = (wake - bed) / 3600000;
    return h > 20 ? null : Math.round(h * 10) / 10;
  }
  /** When to wake after `hours` of sleep from now (the 6 to 9 hour picks). */
  function wakeAfter(hours, now) {
    return (now || Date.now()) + hours * 3600000;
  }

  function recent(nights, days, now) {
    var from = ymd((now || Date.now()) - (days - 1) * DAY);
    return (nights || []).filter(function (n) { return n && n.date >= from && typeof n.hours === "number"; });
  }
  function averageHours(nights, days, now) {
    var r = recent(nights, days, now);
    if (!r.length) return null;
    var s = 0;
    r.forEach(function (n) { s += n.hours; });
    return Math.round((s / r.length) * 10) / 10;
  }
  // Bedtime as minutes after noon, so 23:00 and 00:30 sit next to each other.
  function bedMinutes(ms) {
    var d = new Date(ms), m = d.getHours() * 60 + d.getMinutes() - 720;
    return m < 0 ? m + 1440 : m;
  }
  /**
   * How steady bedtimes are: the typical spread from the average bedtime, in minutes (standard deviation), plus the
   * average bedtime itself. Needs three nights with a bedtime.
   */
  function bedtimeSteadiness(nights, days, now) {
    var r = (nights || []).filter(function (n) {
      return n && n.bedtime && n.date >= ymd((now || Date.now()) - (days - 1) * DAY);
    });
    if (r.length < 3) return null;
    var mins = r.map(function (n) { return bedMinutes(n.bedtime); });
    var mean = mins.reduce(function (a, b) { return a + b; }, 0) / mins.length;
    var sd = Math.sqrt(mins.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / mins.length);
    var avg = Math.round(mean + 720) % 1440;
    return { spread: Math.round(sd), average: pad(Math.floor(avg / 60)) + ":" + pad(avg % 60), nights: r.length };
  }
  /** This week's sleep debt: the hours each logged night in the last 7 days fell short of the goal, added up. */
  function sleepDebt(nights, goal, now) {
    var r = recent(nights, 7, now), debt = 0;
    r.forEach(function (n) { debt += Math.max(0, goal - n.hours); });
    return { hours: Math.round(debt * 10) / 10, nights: r.length };
  }
  /**
   * Which dream themes come up after short nights (an hour or more under the goal) compared with other nights.
   * `analyze` is DreamThemes.analyze. Returns the themes seen after short nights, most common first.
   */
  function themesAfterShortNights(nights, entries, analyze, goal) {
    var byId = {};
    (entries || []).forEach(function (e) { byId[e.id] = e; });
    var shortDreams = 0, otherDreams = 0, shortCounts = {}, otherCounts = {};
    (nights || []).forEach(function (n) {
      var e = n && n.dreamId && byId[n.dreamId];
      if (!e || typeof n.hours !== "number") return;
      var isShort = n.hours <= goal - 1;
      var themes = analyze(e.text).themes;
      if (isShort) shortDreams++; else otherDreams++;
      themes.forEach(function (t) {
        var c = isShort ? shortCounts : otherCounts;
        c[t.name] = (c[t.name] || 0) + 1;
      });
    });
    var list = Object.keys(shortCounts).map(function (k) {
      return { name: k, short: shortCounts[k], other: otherCounts[k] || 0 };
    }).sort(function (a, b) { return b.short - a.short || a.name.localeCompare(b.name); });
    return { shortDreams: shortDreams, otherDreams: otherDreams, themes: list };
  }

  /** Cleans one night read from storage or a backup. Returns null if it isn't one. */
  function cleanNight(n) {
    if (!n || typeof n !== "object" || !n.id || !/^\d{4}-\d{2}-\d{2}$/.test(n.date)) return null;
    var num = function (v, lo, hi) { v = Number(v); return isFinite(v) && v >= lo && v <= hi ? v : null; };
    return {
      id: String(n.id), date: n.date,
      bedtime: num(n.bedtime, 0, 9e15), wake: num(n.wake, 0, 9e15),
      hours: num(n.hours, 0, 20), quality: num(n.quality, 1, 10), wakings: num(n.wakings, 0, 50),
      worries: String(n.worries || "").slice(0, 4000),
      mix: Array.isArray(n.mix) ? n.mix.map(String).slice(0, 5) : [],
      dreamId: n.dreamId ? String(n.dreamId) : null,
      created: num(n.created, 0, 9e15) || Date.now(),
    };
  }
  function cleanMix(m) {
    if (!m || typeof m !== "object" || !m.name || !Array.isArray(m.layers)) return null;
    return {
      id: String(m.id || m.name), name: String(m.name).slice(0, 40),
      layers: m.layers.filter(function (l) { return l && l.id; }).slice(0, 5).map(function (l) {
        var v = Number(l.volume);
        return { id: String(l.id), volume: isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.6 };
      }),
    };
  }

  /** The one backup file: dreams, nights and saved mixes together. */
  function makeBackup(data) {
    return {
      app: "victis-sleep", version: 2, exported: new Date().toISOString(),
      entries: data.entries || [], nights: data.nights || [], mixes: data.mixes || [],
    };
  }
  /**
   * Adds a backup's contents to `data` (nothing already here is replaced). Takes the new file and old Dream Journal
   * backups ({ app: "dream-journal", entries }). Returns how many of each were added, or throws if it isn't a backup.
   */
  function mergeBackup(data, j, cleanEntry) {
    if (!j || (j.app !== "victis-sleep" && j.app !== "dream-journal") || !Array.isArray(j.entries)) throw new Error("not a backup");
    var added = { entries: 0, nights: 0, mixes: 0 };
    var have = {};
    data.entries.forEach(function (e) { have["e" + e.id] = true; });
    (data.nights || []).forEach(function (n) { have["n" + n.id] = true; });
    (data.mixes || []).forEach(function (m) { have["m" + m.id] = true; });
    j.entries.forEach(function (e) {
      var c = cleanEntry(e);
      if (!c || have["e" + c.id]) return;
      data.entries.push(c); have["e" + c.id] = true; added.entries++;
    });
    (Array.isArray(j.nights) ? j.nights : []).forEach(function (n) {
      var c = cleanNight(n);
      if (!c || have["n" + c.id]) return;
      data.nights.push(c); have["n" + c.id] = true; added.nights++;
    });
    (Array.isArray(j.mixes) ? j.mixes : []).forEach(function (m) {
      var c = cleanMix(m);
      if (!c || have["m" + c.id]) return;
      data.mixes.push(c); have["m" + c.id] = true; added.mixes++;
    });
    return added;
  }

  // Breathing patterns for the pacer: [phase, seconds] in order, repeated.
  var BREATHING = {
    "478": { name: "4-7-8", steps: [["Breathe in", 4], ["Hold", 7], ["Breathe out", 8]] },
    box: { name: "Box", steps: [["Breathe in", 4], ["Hold", 4], ["Breathe out", 4], ["Hold", 4]] },
  };
  /** Where the pacer is `elapsed` seconds in: { label, step, secondsLeft, round }. */
  function breathAt(patternId, elapsed) {
    var p = BREATHING[patternId] || BREATHING["478"], total = 0;
    p.steps.forEach(function (s) { total += s[1]; });
    var round = Math.floor(elapsed / total), t = elapsed - round * total;
    for (var i = 0; i < p.steps.length; i++) {
      if (t < p.steps[i][1]) return { label: p.steps[i][0], step: i, secondsLeft: Math.ceil(p.steps[i][1] - t), round: round + 1 };
      t -= p.steps[i][1];
    }
    return { label: p.steps[0][0], step: 0, secondsLeft: p.steps[0][1], round: round + 2 };
  }

  var TIMER_MINUTES = [15, 30, 45, 60, 90, 0]; // 0 = all night
  var GOALS = [6, 6.5, 7, 7.5, 8, 8.5, 9];

  var api = {
    ymd: ymd, hm: hm, atTime: atTime, hoursBetween: hoursBetween, wakeAfter: wakeAfter,
    averageHours: averageHours, bedtimeSteadiness: bedtimeSteadiness, sleepDebt: sleepDebt,
    themesAfterShortNights: themesAfterShortNights, cleanNight: cleanNight, cleanMix: cleanMix,
    makeBackup: makeBackup, mergeBackup: mergeBackup, BREATHING: BREATHING, breathAt: breathAt,
    TIMER_MINUTES: TIMER_MINUTES, GOALS: GOALS,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SleepLog = api;
})(typeof window !== "undefined" ? window : this);
