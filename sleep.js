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

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(ms) {
    var d = new Date(ms);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function hm(ms) {
    var d = new Date(ms);
    return pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  /** "07:30" as { hour, minute }, or null if it isn't a real clock time (so "00:30" stays half past midnight). */
  function parseHM(text) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(text == null ? "" : text).trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return { hour: +m[1], minute: +m[2] };
  }
  /**
   * "22:30" on the evening before `wakeDay`, or the same morning for times before noon, as ms. The day before is a
   * calendar day, not 24 hours back, so the night the clocks change still lands on the right hour.
   */
  function atTime(text, baseMs, evening) {
    var t = parseHM(text);
    if (!t) return null;
    var d = new Date(baseMs);
    if (evening && t.hour >= 12) d.setDate(d.getDate() - 1);
    d.setHours(t.hour, t.minute, 0, 0);
    return d.getTime();
  }
  /** The next time the clock shows "07:00" (today if it's more than a minute ahead, otherwise tomorrow), as ms. */
  function nextAt(text, now) {
    var t = parseHM(text) || { hour: 7, minute: 0 }, base = now || Date.now(), d = new Date(base);
    d.setHours(t.hour, t.minute, 0, 0);
    if (d.getTime() <= base + 60000) {
      // Tomorrow on the calendar, then the clock time again: adding 24 hours would ring an hour off when the clocks change.
      d.setDate(d.getDate() + 1);
      d.setHours(t.hour, t.minute, 0, 0);
    }
    return d.getTime();
  }
  /** The calendar date `days` days before `now` (YYYY-MM-DD), counted in days, not 24-hour blocks. */
  function daysBefore(now, days) {
    var d = new Date(now || Date.now());
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - days);
    return ymd(d.getTime());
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
    var from = daysBefore(now, days - 1);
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
      return n && n.bedtime && n.date >= daysBefore(now, days - 1);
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

  // A backup file can hold anything. Only plain strings and numbers are kept as text, so an object like
  // {"toString": null} can't throw halfway through a restore.
  function str(v) { return typeof v === "string" ? v : typeof v === "number" && isFinite(v) ? String(v) : ""; }
  function num(v, lo, hi) { v = typeof v === "number" || typeof v === "string" ? Number(v) : NaN; return isFinite(v) && v >= lo && v <= hi ? v : null; }

  /** Cleans one night read from storage or a backup. Returns null if it isn't one. */
  function cleanNight(n) {
    if (!n || typeof n !== "object" || !str(n.id) || !/^\d{4}-\d{2}-\d{2}$/.test(str(n.date))) return null;
    return {
      id: str(n.id), date: n.date,
      bedtime: num(n.bedtime, 0, 9e15), wake: num(n.wake, 0, 9e15),
      hours: num(n.hours, 0, 20), quality: num(n.quality, 1, 10), wakings: num(n.wakings, 0, 50),
      worries: str(n.worries).slice(0, 4000),
      mix: Array.isArray(n.mix) ? n.mix.map(str).filter(Boolean).slice(0, 5) : [],
      dreamId: str(n.dreamId) || null,
      created: num(n.created, 0, 9e15) || Date.now(),
    };
  }
  function cleanMix(m) {
    if (!m || typeof m !== "object" || !str(m.name) || !Array.isArray(m.layers)) return null;
    return {
      id: str(m.id) || str(m.name), name: str(m.name).slice(0, 40),
      layers: m.layers.filter(function (l) { return l && typeof l === "object" && str(l.id); }).slice(0, 5).map(function (l) {
        var v = num(l.volume, -Infinity, Infinity);
        return { id: str(l.id), volume: v != null ? Math.max(0, Math.min(1, v)) : 0.6 };
      }),
    };
  }
  /**
   * Cleans one dream read from a backup. Returns null if it isn't one. Its earlier versions and saved readings are
   * cleaned too, because the dream's page draws them and a broken one would stop that page from opening.
   */
  function cleanEntry(e) {
    if (!e || typeof e !== "object" || typeof e.text !== "string" || !str(e.id)) return null;
    var time = function (v) { return num(v, 0, 9e15); };
    return {
      id: str(e.id), created: time(e.created) || Date.now(), updated: time(e.updated) || Date.now(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) ? e.date : ymd(Date.now()), title: str(e.title), text: e.text,
      moods: Array.isArray(e.moods) ? e.moods.map(str).filter(Boolean) : [], source: e.source === "voice" ? "voice" : "typed",
      seconds: num(e.seconds, 0, 1e7) || 0,
      versions: Array.isArray(e.versions) ? e.versions.filter(function (v) { return v && typeof v === "object" && typeof v.text === "string"; })
        .map(function (v) { return { text: v.text, title: str(v.title), at: time(v.at) }; }) : [],
      readings: Array.isArray(e.readings) ? e.readings.filter(function (r) { return r && typeof r === "object" && typeof r.text === "string"; })
        .map(function (r) { return { style: str(r.style), text: r.text, at: time(r.at) }; }) : [],
      nightId: str(e.nightId) || undefined,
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
    data.nights = data.nights || [];
    data.mixes = data.mixes || [];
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
  /**
   * Restores a backup into `data` and saves it with `save` (which returns false when the phone is out of space).
   * If the file is broken or won't fit, `data` is put back exactly as it was, so a failed restore can't leave
   * half a backup in memory that then makes every later save fail too. Returns what was added, or throws.
   */
  function restoreBackup(data, j, save) {
    var had = { entries: data.entries.length, nights: (data.nights || []).length, mixes: (data.mixes || []).length };
    data.nights = data.nights || [];
    data.mixes = data.mixes || [];
    var undo = function () {
      data.entries.length = had.entries;
      data.nights.length = had.nights;
      data.mixes.length = had.mixes;
    };
    var added;
    try {
      added = mergeBackup(data, j, cleanEntry);
    } catch (err) {
      undo();
      throw err;
    }
    if (added.entries + added.nights + added.mixes && save() === false) {
      undo();
      var full = new Error("no space");
      full.noSpace = true;
      throw full;
    }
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
    ymd: ymd, hm: hm, parseHM: parseHM, atTime: atTime, nextAt: nextAt, hoursBetween: hoursBetween, wakeAfter: wakeAfter,
    averageHours: averageHours, bedtimeSteadiness: bedtimeSteadiness, sleepDebt: sleepDebt,
    themesAfterShortNights: themesAfterShortNights, cleanNight: cleanNight, cleanMix: cleanMix, cleanEntry: cleanEntry,
    makeBackup: makeBackup, mergeBackup: mergeBackup, restoreBackup: restoreBackup, BREATHING: BREATHING, breathAt: breathAt,
    TIMER_MINUTES: TIMER_MINUTES, GOALS: GOALS,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SleepLog = api;
})(typeof window !== "undefined" ? window : this);
