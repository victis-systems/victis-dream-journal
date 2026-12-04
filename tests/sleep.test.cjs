// Victis Sleep: the sounds made in code, the sleep timer plan, the sleep log patterns and the one backup file.
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../sounds.js");
const L = require("../sleep.js");
const T = require("../themes.js");

test("13 sounds, all made in code, mixed five at most", () => {
  assert.equal(S.SOUNDS.length, 13);
  assert.equal(S.MAX_LAYERS, 5);
  const ids = S.SOUNDS.map((s) => s.id);
  for (const want of ["white", "pink", "brown", "rain", "wind", "surf", "heartbeat", "fan"]) assert.ok(ids.includes(want), want);
  assert.equal(new Set(ids).size, 13, "no duplicates");
});

test("every sound renders a clean stereo loop with no click where it repeats", () => {
  const sr = 16000;
  for (const s of S.SOUNDS) {
    const t0 = Date.now();
    const r = S.render(s.id, sr);
    const ms = Date.now() - t0;
    assert.equal(r.left.length, Math.round(sr * s.seconds), s.id);
    assert.equal(r.right.length, r.left.length);
    let peak = 0, sum = 0, maxStep = 0;
    for (let i = 0; i < r.left.length; i++) {
      const v = r.left[i];
      assert.ok(Number.isFinite(v), s.id + " has a bad sample");
      peak = Math.max(peak, Math.abs(v), Math.abs(r.right[i]));
      sum += v * v;
      if (i) maxStep = Math.max(maxStep, Math.abs(v - r.left[i - 1]));
    }
    assert.ok(peak <= 0.6001 && peak > 0.5, s.id + " is levelled to 0.6 (" + peak + ")");
    assert.ok(Math.sqrt(sum / r.left.length) > 0.01, s.id + " isn't silent");
    // The jump from the last sample back to the first is no bigger than the sound's own biggest step.
    const wrap = Math.abs(r.left[0] - r.left[r.left.length - 1]);
    assert.ok(wrap <= maxStep + 1e-6, s.id + " clicks at the loop point (" + wrap + " > " + maxStep + ")");
    assert.ok(ms < 4000, s.id + " renders fast enough (" + ms + " ms)");
  }
});

test("a sound renders the same every time, and left and right differ (a wide sound)", () => {
  const a = S.render("rain", 8000), b = S.render("rain", 8000);
  assert.deepEqual(Array.from(a.left.slice(0, 50)), Array.from(b.left.slice(0, 50)));
  assert.notDeepEqual(Array.from(a.left.slice(1000, 1050)), Array.from(a.right.slice(1000, 1050)));
});

test("the sleep timer fades for two minutes and ends at zero; short timers fade for their whole length", () => {
  assert.deepEqual(S.fadePlan(15 * 60), { fadeStart: 780, end: 900 });
  assert.deepEqual(S.fadePlan(90 * 60), { fadeStart: 5280, end: 5400 });
  assert.deepEqual(S.fadePlan(30, 10), { fadeStart: 20, end: 30 });
  assert.deepEqual(S.fadePlan(60, 120), { fadeStart: 0, end: 60 });
  assert.deepEqual(L.TIMER_MINUTES, [15, 30, 45, 60, 90, 0]);
});

const day = (s) => new Date(s).getTime();
const nightsWeek = [
  { id: "a", date: "2026-12-01", bedtime: day("2026-11-30T23:00"), wake: day("2026-12-01T06:00"), hours: 7 },
  { id: "b", date: "2026-12-02", bedtime: day("2026-12-01T23:30"), wake: day("2026-12-02T05:30"), hours: 6 },
  { id: "c", date: "2026-12-03", bedtime: day("2026-12-03T00:30"), wake: day("2026-12-03T08:30"), hours: 8 },
  { id: "d", date: "2026-12-04", bedtime: day("2026-12-03T22:30"), wake: day("2026-12-04T03:30"), hours: 5 },
];
const NOW = day("2026-12-04T09:00");

test("hours, average, steadiness and weekly sleep debt", () => {
  assert.equal(L.hoursBetween(day("2026-12-03T23:00"), day("2026-12-04T06:30")), 7.5);
  assert.equal(L.hoursBetween(day("2026-12-04T06:30"), day("2026-12-03T23:00")), null);
  assert.equal(L.averageHours(nightsWeek, 7, NOW), 6.5);
  assert.equal(L.averageHours([], 7, NOW), null);
  const st = L.bedtimeSteadiness(nightsWeek, 30, NOW);
  assert.equal(st.nights, 4);
  assert.equal(st.average, "23:23"); // 23:00, 23:30, 00:30, 22:30 averaged across midnight (23:22.5)
  assert.ok(st.spread > 30 && st.spread < 50, "spread in minutes: " + st.spread);
  assert.deepEqual(L.sleepDebt(nightsWeek, 8, NOW), { hours: 6, nights: 4 }); // 1 + 2 + 0 + 3
  assert.equal(L.bedtimeSteadiness(nightsWeek.slice(0, 2), 30, NOW), null, "needs three nights");
});

test("times typed in the log land on the right day", () => {
  const morning = day("2026-12-04T07:10");
  assert.equal(L.atTime("23:15", morning, true), day("2026-12-03T23:15"), "an evening bedtime is the night before");
  assert.equal(L.atTime("00:40", morning, true), day("2026-12-04T00:40"));
  assert.equal(L.atTime("06:50", morning, false), day("2026-12-04T06:50"));
  assert.equal(L.atTime("nope", morning, true), null);
  assert.equal(L.wakeAfter(8, day("2026-12-03T23:00")), day("2026-12-04T07:00"));
});

test("dream themes after short nights", () => {
  const entries = [
    { id: "e1", text: "I was being chased through a school and my teeth fell out." },
    { id: "e2", text: "I was flying over water." },
    { id: "e3", text: "Someone chased me down a long road." },
  ];
  const nights = [
    { id: "n1", date: "2026-12-01", hours: 5, dreamId: "e1" },
    { id: "n2", date: "2026-12-02", hours: 8, dreamId: "e2" },
    { id: "n3", date: "2026-12-03", hours: 6.5, dreamId: "e3" },
  ];
  const r = L.themesAfterShortNights(nights, entries, T.analyze, 8);
  assert.equal(r.shortDreams, 2);
  assert.equal(r.otherDreams, 1);
  assert.equal(r.themes[0].name, "Being chased");
  assert.equal(r.themes[0].short, 2);
});

test("one backup holds dreams, nights and mixes, and old Dream Journal backups still restore", () => {
  const clean = (e) => (e && e.id && typeof e.text === "string" ? { id: String(e.id), text: e.text } : null);
  const data = { entries: [{ id: "x", text: "old" }], nights: [], mixes: [] };
  const old = { app: "dream-journal", version: 1, entries: [{ id: "x", text: "dup" }, { id: "y", text: "a dream" }] };
  assert.deepEqual(L.mergeBackup(data, old, clean), { entries: 1, nights: 0, mixes: 0 });
  const full = L.makeBackup({
    entries: [{ id: "z", text: "z dream" }],
    nights: [{ id: "n1", date: "2026-12-04", hours: 7.5, quality: 8, wakings: 1, mix: ["rain", "fan"], dreamId: "z", worries: "rent" }],
    mixes: [{ id: "m1", name: "Rainy night", layers: [{ id: "rain", volume: 0.7 }, { id: "fan", volume: 2 }] }],
  });
  assert.equal(full.app, "victis-sleep");
  const back = JSON.parse(JSON.stringify(full));
  assert.deepEqual(L.mergeBackup(data, back, clean), { entries: 1, nights: 1, mixes: 1 });
  assert.equal(data.nights[0].quality, 8);
  assert.equal(data.nights[0].dreamId, "z");
  assert.equal(data.mixes[0].layers[1].volume, 1, "volumes are kept between 0 and 1");
  assert.deepEqual(L.mergeBackup(data, back, clean), { entries: 0, nights: 0, mixes: 0 }, "nothing twice");
  assert.throws(() => L.mergeBackup(data, { app: "other", entries: [] }, clean));
  assert.equal(L.cleanNight({ id: "n", date: "2026-12-04", quality: 42 }).quality, null, "out-of-range quality is dropped");
});

test("the breathing pacer: 4-7-8 and box", () => {
  assert.deepEqual(L.breathAt("478", 0), { label: "Breathe in", step: 0, secondsLeft: 4, round: 1 });
  assert.equal(L.breathAt("478", 5).label, "Hold");
  assert.equal(L.breathAt("478", 12).label, "Breathe out");
  assert.equal(L.breathAt("478", 19).round, 2);
  assert.equal(L.breathAt("box", 13).label, "Hold");
  assert.equal(L.breathAt("box", 13).step, 3);
});
