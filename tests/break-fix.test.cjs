// Break-and-fix checks: hostile backups, damaged storage, clocks changing, a hanging network, the mixer after its
// timer. Every dream here is made up. Plain Node, no dependencies: the page runs in a small fake DOM.
process.env.TZ = "America/Los_Angeles";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const L = require("../sleep.js");

const ROOT = path.join(__dirname, "..");
const local = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h || 0, mi || 0).getTime();

// ---- Dates and clocks -----------------------------------------------------------------------------------------

test("a bedtime typed for the night the clocks go forward or back lands on the right hour", () => {
  // US clocks go forward on 2026-03-08 and back on 2026-11-01 (America/Los_Angeles).
  assert.equal(L.atTime("22:30", local(2026, 3, 8, 7, 0), true), local(2026, 3, 7, 22, 30));
  assert.equal(L.atTime("22:30", local(2026, 11, 1, 7, 0), true), local(2026, 10, 31, 22, 30));
  assert.equal(L.hoursBetween(L.atTime("22:30", local(2026, 3, 8, 7, 0), true), local(2026, 3, 8, 7, 0)), 7.5, "an hour is lost that night");
  assert.equal(L.hoursBetween(L.atTime("22:30", local(2026, 11, 1, 7, 0), true), local(2026, 11, 1, 7, 0)), 9.5, "an hour is gained that night");
});

test("a time that isn't on a clock is refused instead of rolling into another day", () => {
  assert.equal(L.atTime("25:99", local(2026, 12, 4, 7), false), null);
  assert.equal(L.atTime("24:00", local(2026, 12, 4, 7), false), null);
  assert.deepEqual(L.parseHM("00:30"), { hour: 0, minute: 30 });
  assert.equal(L.parseHM(""), null);
  assert.equal(L.parseHM({}), null);
});

test("the wake alarm rings at the clock time the morning the clocks change, and over month, leap day and year ends", () => {
  assert.equal(L.nextAt("07:00", local(2026, 3, 7, 21, 0)), local(2026, 3, 8, 7, 0), "spring forward");
  assert.equal(L.nextAt("07:00", local(2026, 10, 31, 21, 0)), local(2026, 11, 1, 7, 0), "fall back");
  assert.equal(L.nextAt("07:00", local(2028, 2, 28, 23, 0)), local(2028, 2, 29, 7, 0), "leap day");
  assert.equal(L.nextAt("07:00", local(2026, 1, 31, 23, 0)), local(2026, 2, 1, 7, 0), "month end");
  assert.equal(L.nextAt("06:15", local(2026, 12, 31, 22, 0)), local(2027, 1, 1, 6, 15), "year end");
  assert.equal(L.nextAt("23:00", local(2026, 12, 4, 21, 0)), local(2026, 12, 4, 23, 0), "later today");
  assert.equal(L.nextAt("00:30", local(2026, 12, 4, 21, 0)), local(2026, 12, 5, 0, 30), "half past midnight stays midnight");
});

test("this week's average covers seven calendar days, even the week the clocks go forward", () => {
  const nights = [
    { id: "a", date: "2026-03-07", hours: 2 },
    { id: "b", date: "2026-03-10", hours: 8 },
  ];
  // Half past midnight on 2026-03-14: the last seven days are 03-08 to 03-14.
  assert.equal(L.averageHours(nights, 7, local(2026, 3, 14, 0, 30)), 8);
  assert.deepEqual(L.sleepDebt(nights, 8, local(2026, 3, 14, 0, 30)), { hours: 0, nights: 1 });
});

// ---- Backups --------------------------------------------------------------------------------------------------

const hostileBackup = () => JSON.parse(JSON.stringify({
  app: "victis-sleep", version: 2,
  entries: [
    { id: "d1", text: "I was flying over a made-up city made of glass.", date: "2028-02-29", readings: [null, 5, { style: "plain", text: "A made-up reading.", at: 1 }], versions: [null, { text: "older" }], moods: ["Calm", { toString: null }] },
    { id: { toString: null }, text: "bad id" },
    { id: "__proto__", text: "A dream whose id is __proto__." },
  ],
  nights: [
    { id: { toString: null }, date: "2026-12-01", hours: 7 },
    { id: "n1", date: "2026-12-02", hours: 7, mix: ["rain", { toString: null }], worries: { toString: null } },
  ],
  mixes: [
    { id: "m1", name: { toString: null }, layers: [] },
    { id: "m2", name: "Made-up mix", layers: [{ id: "rain", volume: "loud" }, { id: { toString: null } }, null] },
  ],
}));

test("one broken item in a backup is skipped instead of stopping the whole restore halfway", () => {
  const data = { entries: [], nights: [], mixes: [] };
  const added = L.restoreBackup(data, hostileBackup(), () => true);
  assert.deepEqual(added, { entries: 2, nights: 1, mixes: 1 });
  assert.deepEqual(data.nights[0].mix, ["rain"]);
  assert.equal(data.nights[0].worries, "");
  assert.deepEqual(data.mixes[0].layers, [{ id: "rain", volume: 0.6 }]);
  const d1 = data.entries.find((e) => e.id === "d1");
  assert.equal(d1.readings.length, 1, "broken saved readings are left out");
  assert.equal(d1.versions.length, 1, "broken earlier versions are left out");
  assert.deepEqual(d1.moods, ["Calm"]);
  assert.equal(d1.date, "2028-02-29", "leap day is a real date");
  assert.equal(({}).toString === Object.prototype.toString && ({}).polluted, undefined, "nothing reaches Object.prototype");
});

test("a backup too big for the phone is undone, so later saves still work", () => {
  const data = { entries: [{ id: "keep", text: "A made-up dream already here." }], nights: [], mixes: [] };
  assert.throws(() => L.restoreBackup(data, hostileBackup(), () => false), (e) => e.noSpace === true);
  assert.equal(data.entries.length, 1);
  assert.equal(data.nights.length, 0);
  assert.equal(data.mixes.length, 0);
  assert.throws(() => L.restoreBackup(data, { app: "other", entries: [] }, () => true));
  assert.equal(data.entries.length, 1);
});

// ---- The page, in a small fake DOM ----------------------------------------------------------------------------

function fakeAudio() {
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
  return class FakeAudioContext {
    constructor() { this.sampleRate = 4000; this.currentTime = 0; this.state = "running"; this.destination = {}; }
    createGain() { return { gain: param(), connect() {} }; }
    createBufferSource() { return { connect() {}, start() {}, stop() {}, loop: false, buffer: null }; }
    createBuffer(ch, len, sr) { return { duration: len / sr, copyToChannel() {} }; }
    resume() { this.state = "running"; return Promise.resolve(); }
    suspend() { this.state = "suspended"; return Promise.resolve(); }
  };
}

function bootPage(opts) {
  opts = opts || {};
  const els = new Map();
  const stub = (id) => ({
    id, innerHTML: "", textContent: "", value: "", style: { setProperty() {} }, files: null,
    focus() {}, setSelectionRange() {}, click() {}, remove() {}, setAttribute() {}, appendChild() {},
  });
  const listeners = {};
  const timers = [];
  const store = new Map(Object.entries(opts.storage || {}));
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (opts.quota && String(v).length > opts.quota) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; }
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  };
  const document = {
    hidden: false,
    body: { appendChild() {} },
    getElementById: (id) => { if (!els.has(id)) els.set(id, stub(id)); return els.get(id); },
    createElement: () => stub(""),
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); },
  };
  const fetches = [];
  const ctx = {
    document, localStorage, console, JSON, Math, Date, Promise, Object, Array, String, Number, Error, RegExp, isFinite,
    AbortController, Blob, URL,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: (i) => { if (timers[i - 1]) timers[i - 1].fn = null; },
    setInterval: () => 0, clearInterval() {},
    confirm: () => true, prompt: () => "Made-up mix",
    scrollTo() {},
    FileReader: class { readAsText(f) { this.result = f.text; this.onload(); } },
    fetch: (url, init) => { fetches.push({ url, init }); return (opts.fetch || (() => Promise.reject(new TypeError("offline"))))(url, init); },
    AudioContext: fakeAudio(),
    Capacitor: opts.capacitor,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ["themes.js", "sounds.js", "sleep.js"]) vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInContext(inline, ctx, { filename: "index.html" });
  const el = (dataset, attrs) => ({
    dataset, classList: { contains: () => false, toggle() {} }, setAttribute() {},
    hasAttribute: (k) => !!(attrs && attrs[k]), closest() { return this; },
  });
  const fire = (type, ev) => (listeners[type] || []).forEach((fn) => fn(ev));
  return {
    store, fetches, timers, ctx,
    app: () => els.get("app").innerHTML,
    data: () => JSON.parse(store.get("dreamjournal.v1") || "null"),
    click: (dataset) => { const t = el(dataset); fire("click", { target: t }); },
    input: (field, value) => fire("input", { target: { dataset: { field }, value, selectionStart: 0 } }),
    change: (target) => fire("change", { target }),
    runTimers: (minMs) => timers.forEach((t) => { if (t.fn && t.ms >= (minMs || 0)) { const f = t.fn; t.fn = null; f(); } }),
  };
}
const flush = () => new Promise((r) => setImmediate(r));
const saved = (obj) => ({ "dreamjournal.v1": JSON.stringify(obj) });

test("damaged saved data doesn't leave the app on a blank screen", () => {
  const page = bootPage({ storage: saved({ entries: [null, 7, { id: "a", text: "A made-up dream about a lighthouse.", date: "2026-12-01" }], nights: [null, { id: "n" }], mixes: [null, { id: "m" }], settings: "broken" }) });
  for (const tab of ["record", "journal", "patterns", "night", "settings"]) {
    page.click({ tab });
    assert.ok(page.app().length > 0 && !/Loading…/.test(page.app()), tab + " draws");
  }
  page.click({ open: "a" });
  assert.match(page.app(), /lighthouse/);
});

test("a restored dream with broken readings still opens, and nothing in it becomes HTML", () => {
  const page = bootPage();
  const evil = '<img src=x onerror="alert(1)">';
  const backup = { app: "victis-sleep", entries: [{ id: "x1", title: evil, text: "I walked through a made-up market. " + evil, moods: [evil], readings: [null, { style: evil, text: evil, at: 1 }], versions: [null, { text: evil, at: 1 }] }], nights: [], mixes: [{ id: evil, name: evil, layers: [{ id: "rain" }] }] };
  page.change({ id: "f-import", files: [{ text: JSON.stringify(backup) }], value: "x" });
  assert.equal(page.data().entries.length, 1);
  page.click({ open: "x1" });
  assert.match(page.app(), /made-up market/);
  page.click({ act: "history" });
  page.click({ tab: "journal" });
  page.click({ tab: "night" });
  for (const v of ["record", "journal", "night"]) { page.click({ tab: v }); assert.ok(!/<img/i.test(page.app()), v + " has no raw HTML from the backup"); }
  page.click({ open: "x1" });
  assert.ok(!/<img/i.test(page.app()), "the dream's page has no raw HTML from the backup");
});

test("a mix from a backup with a sound that doesn't exist plays the rest instead of throwing", () => {
  const page = bootPage({ storage: saved({ entries: [], mixes: [{ id: "m1", name: "Made-up", layers: [{ id: "no-such-sound", volume: 0.5 }, { id: "rain", volume: 0.5 }] }], settings: { timerMin: 0 } }) });
  page.click({ tab: "night" });
  page.click({ mix: "m1" });
  assert.deepEqual(page.ctx.SleepSounds && page.ctx.victisSleepDebug.mixer.ids(), ["rain"]);
});

test("a restore that doesn't fit on the phone is undone, and the next dream still saves", () => {
  const page = bootPage({ quota: 5000 });
  const big = { app: "victis-sleep", entries: [{ id: "big", text: "A made-up dream. ".repeat(1000) }], nights: [], mixes: [] };
  page.change({ id: "f-import", files: [{ text: JSON.stringify(big) }], value: "x" });
  page.click({ act: "type" });
  page.input("text", "A short made-up dream about a red kite.");
  page.click({ act: "save-draft" });
  const d = page.data();
  assert.ok(d, "the new dream was saved");
  assert.deepEqual(d.entries.map((e) => e.text), ["A short made-up dream about a red kite."]);
});

const withKey = () => saved({
  entries: [{ id: "e1", text: "A made-up dream: I was chased through a school by a dog.", date: "2026-12-03", readings: [] }],
  nights: [{ id: "n1", date: "2026-12-03", hours: 6, worries: "made-up worry" }],
  settings: { aiKey: "made-up-key", sendOk: true, balance: 3 },
});

test("an AI reading sends only the one dream's text, the style and the theme names", async () => {
  const page = bootPage({ storage: withKey(), fetch: () => Promise.resolve({ status: 200, text: () => Promise.resolve('{"ok":true,"reply":"A made-up reading.","balance":2}') }) });
  page.click({ open: "e1" });
  page.click({ act: "read" });
  page.click({ act: "send" });
  await flush(); await flush();
  assert.equal(page.fetches.length, 1);
  const f = page.fetches[0];
  assert.equal(f.url, "https://systems-api.victis.systems/api/ai/dream.analyze");
  const body = JSON.parse(f.init.body);
  assert.deepEqual(Object.keys(body), ["input"]);
  assert.deepEqual(Object.keys(body.input).sort(), ["dream", "style", "themes"]);
  assert.equal(body.input.dream, "A made-up dream: I was chased through a school by a dog.");
  assert.ok(body.input.themes.every((t) => typeof t === "string"));
  assert.ok(!/made-up worry/.test(f.init.body), "nothing from the sleep log goes");
  assert.deepEqual(Object.keys(f.init.headers).sort(), ["Authorization", "Content-Type"]);
  assert.equal(page.data().entries[0].readings.length, 1);
});

test("offline, bad JSON or a hanging connection: the reading fails cleanly and the dream stays", async () => {
  for (const kind of ["offline", "bad-json", "hang"]) {
    const fetch = kind === "offline" ? () => Promise.reject(new TypeError("Failed to fetch"))
      : kind === "bad-json" ? () => Promise.resolve({ status: 200, text: () => Promise.resolve("<html>captive portal</html>") })
      : (url, init) => new Promise((resolve, reject) => { init.signal && init.signal.addEventListener("abort", () => reject(new Error("aborted"))); });
    const page = bootPage({ storage: withKey(), fetch });
    page.click({ open: "e1" });
    page.click({ act: "read" });
    page.click({ act: "send" });
    await flush();
    if (kind === "hang") page.runTimers(60000);
    await flush(); await flush();
    assert.ok(!/Reading…/.test(page.app()), kind + ": not stuck on Reading…");
    assert.match(page.app(), /role="alert"/, kind + ": says what went wrong");
    assert.equal(page.data().entries[0].text, "A made-up dream: I was chased through a school by a dog.", kind + ": the dream stays");
  }
});

test("removing the AI key offline keeps it, so the server's copy can still be deleted later", async () => {
  const page = bootPage({ storage: withKey() });
  page.click({ tab: "settings" });
  page.click({ act: "forget-key" });
  await flush(); await flush();
  assert.equal(page.data().settings.aiKey, "made-up-key");
  assert.match(page.app(), /still here/);
  const ok = bootPage({ storage: withKey(), fetch: () => Promise.resolve({ status: 204, text: () => Promise.resolve("") }) });
  ok.click({ tab: "settings" });
  ok.click({ act: "forget-key" });
  await flush(); await flush();
  assert.equal(ok.data().settings.aiKey, null);
});

test("a bedtime reminder at half past midnight is set for 00:30, not 22:30", async () => {
  const calls = [];
  const capacitor = {
    isPluginAvailable: (n) => n === "VictisSleep",
    nativePromise: (plugin, method, args) => { calls.push({ method, args }); return Promise.resolve({}); },
    addListener() {},
  };
  const page = bootPage({ capacitor, storage: saved({ entries: [], settings: { reminderOn: true } }) });
  page.click({ tab: "settings" });
  page.change({ dataset: { field: "reminderTime" }, value: "00:30" });
  await flush(); await flush();
  const set = calls.filter((c) => c.method === "setReminder").pop();
  assert.deepEqual(JSON.parse(JSON.stringify(set.args)), { on: true, hour: 0, minute: 30 });
});

// ---- The mixer ------------------------------------------------------------------------------------------------

test("after the sleep timer runs out, a sound can be picked again even if the page's tidy-up timer is late", () => {
  const page = bootPage({ storage: saved({ entries: [], settings: { timerMin: 15 } }) });
  const mixer = page.ctx.victisSleepDebug.mixer;
  page.click({ tab: "night" });
  page.click({ snd: "rain" });
  assert.deepEqual(mixer.ids(), ["rain"]);
  const realNow = Date.now;
  try {
    // 20 minutes later; the screen was off, so the tidy-up timer hasn't run yet.
    Date.now = () => realNow() + 20 * 60000;
    assert.equal(mixer.playing(), false, "a silent layer isn't reported as playing");
    assert.equal(mixer.add("rain"), true);
    assert.deepEqual(mixer.ids(), ["rain"]);
    assert.ok(mixer.endsAt === 0, "the old timer is gone");
  } finally {
    Date.now = realNow;
  }
});
