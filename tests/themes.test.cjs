// The free themes: plain word matching, no AI. Run with: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../themes.js");

const ids = (text) => T.analyze(text).themes.map((t) => t.id);
const groups = (text) => T.analyze(text).categories.flatMap((c) => c.groups.map((g) => g.id));

test("common themes are found from everyday wording", () => {
  assert.ok(ids("Something was chasing me down a dark street and I kept running").includes("chased"));
  assert.ok(ids("I was flying over the city at night").includes("flying"));
  assert.ok(ids("I fell off a cliff and woke up").includes("falling"));
  assert.ok(ids("All my teeth were crumbling in my mouth").includes("teeth"));
  assert.ok(ids("I had an exam at school and never studied").includes("school"));
  assert.ok(ids("I found a door to a new room in my house").includes("house"));
  assert.ok(ids("A woman turned into a wolf in front of me").includes("creatures"));
  assert.ok(ids("I couldn't move or scream at all").includes("trapped"));
});

test("words inside other words don't count", () => {
  assert.ok(!ids("We took the train to see the butterfly garden").includes("water"), "train is not rain");
  assert.ok(!ids("We took the train to see the butterfly garden").includes("flying"), "butterfly is not fly");
  assert.ok(!ids("I ate chocolate cake at my desk all day").includes("late"));
  assert.ok(!ids("I finished my homework on the couch quietly").includes("work"));
});

test("categories follow Hall and Van de Castle's headings", () => {
  const g = groups("My mom and a stranger had a fight in the kitchen and I was scared and crying");
  for (const id of ["family", "strangers", "aggression", "fear", "sadness", "indoors"]) assert.ok(g.includes(id), id);
  assert.deepEqual(T.CATEGORIES.map((c) => c.id), ["characters", "social", "emotions", "fortune", "settings", "objects"]);
});

test("each theme carries a note that offers readings only as possibilities, never as fact", () => {
  for (const th of T.THEMES) {
    assert.ok(th.note.length > 40 && th.note.length < 260, th.id);
    assert.doesNotMatch(th.note, /\b(means|always|will happen|predict)/i, th.id);
  }
  assert.equal(new Set(T.THEMES.map((t) => t.id)).size, T.THEMES.length, "ids are unique");
});

test("a very short entry gets no themes, and empty text is safe", () => {
  assert.deepEqual(T.analyze("dog"), { themes: [], categories: [] });
  assert.deepEqual(T.analyze(""), { themes: [], categories: [] });
  assert.deepEqual(T.analyze(null), { themes: [], categories: [] });
});

test("patterns count dreams, not words, and sort most common first", () => {
  const p = T.patterns([
    { text: "I was flying and flying and flying over the sea" },
    { text: "Flying again, this time over a forest, very happy" },
    { text: "Something was chasing me and I was terrified" },
    { text: "" },
  ]);
  assert.equal(p.dreams, 3);
  assert.equal(p.themes[0].id, "flying");
  assert.equal(p.themes[0].count, 2);
  assert.equal(p.feelings.positive, 1);
  assert.equal(p.feelings.negative, 1);
});
