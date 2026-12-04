/*
 * Victis Sleep: the free dream themes, matched in plain code on the phone. No AI and no network.
 *
 * Two layers, both simple word matching (so they can be wrong, and the app says so):
 *
 * 1. Content categories in the spirit of Hall and Van de Castle's dream coding system (1966): characters,
 *    social interactions (aggression, friendliness, sexuality), emotions, misfortune and good fortune,
 *    success and failure, settings and objects. The real system is coded by trained people reading each
 *    dream; this is a rough keyword version of the same idea.
 * 2. Common dream themes: the ones dream surveys find again and again around the world (being chased,
 *    falling, flying, school and exams, teeth, being late, and so on).
 *
 * Nothing here says what a dream means. The notes describe each theme in a sentence and offer common
 * readings only as possibilities.
 *
 * Works in the page (window.DreamThemes) and in Node (module.exports) for the tests.
 */
(function (root) {
  "use strict";

  // Word stems: "chas" matches chase, chased, chasing. Each entry is a regex source matched on word starts.
  // Kept short and plain on purpose; a stem that's too loose is worse than one that misses.
  function words(list) {
    return new RegExp("\\b(?:" + list.join("|") + ")", "i");
  }

  // ---- 2. Common dream themes ---------------------------------------------------------------------------
  var THEMES = [
    {
      id: "chased",
      name: "Being chased",
      re: words(["chas(?:e|ed|es|ing)\\b", "hunted\\b", "hunting me", "after me\\b", "following me", "followed me", "ran away", "running away", "run away", "pursu", "escap(?:e|ed|ing)\\b", "fle(?:e|eing|d)\\b", "hid(?:e|ing)? from"]),
      note: "Being chased is one of the most common dream themes there is. People often link it to something in waking life they feel pressured by or would rather not face.",
    },
    {
      id: "falling",
      name: "Falling",
      re: words(["fall(?:ing|en)?\\b", "fell\\b", "dropp(?:ed|ing)\\b", "plummet"]),
      note: "Falling dreams are very common, and many people wake from them with a jolt. They're often linked to feeling out of control or unsupported.",
    },
    {
      id: "flying",
      name: "Flying",
      re: words(["fl(?:y|ew|ying|oat|oated|oating)\\b", "soar", "levitat", "hover(?:ed|ing)?\\b"]),
      note: "Flying dreams are common and are often among the most enjoyable. They're often linked to freedom, rising above something, or feeling capable.",
    },
    {
      id: "school",
      name: "School or a test",
      re: words(["school", "class(?:room)?\\b", "exam", "test\\b", "teacher", "homework", "college", "university", "lecture", "grade[sd]?\\b"]),
      note: "School and exam dreams stay common long after school ends. People often link them to being judged, being unprepared, or a test they face now.",
    },
    {
      id: "late",
      name: "Being late",
      re: words(["late\\b", "too late", "miss(?:ed|ing)? (?:the|my|a) (?:bus|train|flight|plane|class|exam|test)", "running out of time", "no time\\b", "hurry"]),
      note: "Running late or missing something is a common dream theme. It's often linked to a sense of pressure or of missed chances.",
    },
    {
      id: "teeth",
      name: "Teeth falling out",
      re: words(["teeth", "tooth", "molar"]),
      note: "Teeth crumbling or falling out is a famously common dream. People often link it to worry about appearance, ageing, or saying the wrong thing.",
    },
    {
      id: "naked",
      name: "Being naked or exposed",
      re: words(["naked", "nude", "no clothes", "without (?:any |my )?clothes", "undressed", "exposed"]),
      note: "Being naked in public is a common dream. It's often linked to feeling exposed, embarrassed, or seen for who you are.",
    },
    {
      id: "trapped",
      name: "Trapped or frozen",
      re: words(["trapp", "stuck\\b", "locked (?:in|up)", "couldn'?t (?:move|run|scream|speak|get out|escape|breathe)", "can'?t (?:move|run|scream|speak|get out|escape|breathe)", "paraly", "frozen\\b", "cage"]),
      note: "Being trapped, or unable to move or scream, is a common dream. It's often linked to feeling stuck or powerless about something.",
    },
    {
      id: "lost",
      name: "Lost or searching",
      re: words(["lost\\b", "couldn'?t find", "can'?t find", "looking for", "search(?:ed|ing)? for", "wrong (?:way|place|room)", "maze"]),
      note: "Being lost, or searching for something you can't find, is a common dream theme. It's often linked to uncertainty or something missing in waking life.",
    },
    {
      id: "death",
      name: "Death or dying",
      re: words(["di(?:e|ed|es|ing)\\b", "dead\\b", "death", "funeral", "killed", "coffin", "grave\\b"]),
      note: "Death shows up in many dreams and is rarely about anything literal. It's often linked to an ending, a change, or worry about someone.",
    },
    {
      id: "deceased",
      name: "Someone who has passed away",
      re: words(["(?:my )?(?:late|deceased) (?:mom|mother|dad|father|grand\\w*|husband|wife|friend|brother|sister)", "who (?:passed|died) (?:away )?(?:years|months|last)", "alive again", "back from the dead", "came back to life"]),
      note: "Dreaming of someone who has died is very common, especially in grief. Many people find these dreams comforting, some find them hard.",
    },
    {
      id: "vehicle",
      name: "A vehicle out of control",
      re: words(["brakes", "crash(?:ed|ing)?\\b", "out of control", "couldn'?t (?:stop|steer)", "can'?t (?:stop|steer)", "car (?:accident|crash)", "swerv"]),
      note: "Driving a car that won't stop or steer is a common dream. It's often linked to feeling a situation is getting away from you.",
    },
    {
      id: "water",
      name: "Water or flooding",
      re: words(["water", "flood", "ocean", "sea\\b", "wave[sd]?\\b", "tsunami", "drown", "swim", "lake", "river", "rain"]),
      note: "Water is one of the most common dream images. Calm or stormy, it's often linked to feelings: how calm, deep, or overwhelming they are.",
    },
    {
      id: "house",
      name: "A house or new rooms",
      re: words(["house", "home\\b", "room[s]?\\b", "hallway", "attic", "basement", "door[s]?\\b", "stairs"]),
      note: "Houses come up often, and finding new rooms in your own house is a well-known dream. They're often linked to yourself, your life, or parts of it you're discovering.",
    },
    {
      id: "animals",
      name: "Animals",
      re: words(["dog[s]?\\b", "pupp", "cat[s]?\\b", "kitten", "snake", "spider", "wolf", "wolves", "bear[s]?\\b", "horse", "bird", "fish\\b", "shark", "lion", "tiger", "rat[s]?\\b", "mouse", "mice", "insect", "bug[s]?\\b"]),
      note: "Animals appear in a large share of dreams. Pets often bring comfort or longing; wild or threatening animals are often linked to strong feelings or instincts.",
    },
    {
      id: "creatures",
      name: "Monsters or strange beings",
      re: words(["monster", "ghost", "zombie", "demon", "alien", "vampire", "shape-?shift", "creature", "witch", "dragon", "werewol", "shadow (?:man|figure|person)", "half (?:human|animal)", "turned into (?:a|an)"]),
      note: "Monsters, ghosts and shapeshifters are common in vivid dreams and nightmares. They often stand for a fear or feeling that hasn't got a clear shape yet.",
    },
    {
      id: "controlled",
      name: "Being watched or controlled",
      re: words(["watching me", "watched me", "spying", "surveil", "tracking me", "tracked me", "government", "corporation", "agents?\\b", "cult\\b", "they wanted me to sign", "forced me", "controlled"]),
      note: "Being watched, tracked or controlled by a group is a recurring dream theme. It's often linked to feeling pressured by rules, systems, or other people's demands.",
    },
    {
      id: "sex",
      name: "Romance or sex",
      re: words(["kiss", "sex\\b", "sexual", "making out", "made out", "slept with", "romanc", "date\\b", "dating", "crush"]),
      note: "Romantic and sexual dreams are common and normal. They're often about closeness, wanting, or qualities you're drawn to, not literally about the person.",
    },
    {
      id: "ex",
      name: "An ex or old flame",
      re: words(["my ex\\b", "ex-(?:boyfriend|girlfriend|husband|wife|partner)", "ex (?:boyfriend|girlfriend|husband|wife|partner)", "old flame", "first love"]),
      note: "Dreaming of an ex is common and is rarely about wanting them back. It's often linked to the feelings or the time of life they stand for.",
    },
    {
      id: "cheating",
      name: "Betrayal or cheating",
      re: words(["cheat(?:ed|ing)? on", "betray", "affair", "lied to me", "lying to me"]),
      note: "Being cheated on or betrayed is a common dream. It's often linked to insecurity or trust, and rarely to anything that's actually happening.",
    },
    {
      id: "pregnant",
      name: "Pregnancy or a baby",
      re: words(["pregnan", "baby", "babies", "giving birth", "gave birth", "newborn"]),
      note: "Pregnancy and babies are common dream images for everyone. They're often linked to something new starting or growing in your life.",
    },
    {
      id: "phone",
      name: "A phone that won't work",
      re: words(["phone (?:wouldn'?t|didn'?t|won'?t|doesn'?t) work", "couldn'?t (?:call|dial|text)", "can'?t (?:call|dial|text)", "dial(?:ed|ing)? (?:the )?wrong", "no signal"]),
      note: "Trying to call someone and the phone won't work is a common frustration dream. It's often linked to struggling to get through to someone.",
    },
    {
      id: "money",
      name: "Finding or losing money",
      re: words(["money", "cash", "coins?\\b", "wallet", "treasure", "rich\\b", "lottery"]),
      note: "Finding or losing money is a common dream theme. It's often linked to worth, security, or what you value.",
    },
    {
      id: "superpowers",
      name: "Powers or magic",
      re: words(["superpower", "magic", "powers\\b", "spell\\b", "teleport", "invisible", "telepath", "could read minds"]),
      note: "Having powers or magic is a common dream, and often a fun one. It's often linked to wanting more control, or to abilities you don't use enough.",
    },
    {
      id: "work",
      name: "Work",
      re: words(["work\\b", "job\\b", "boss", "office", "cowork", "meeting\\b", "shift\\b", "fired\\b"]),
      note: "Work shows up in many dreams; dreams often carry on with what fills the day. They're often linked to pressure, roles, or how you're valued.",
    },
    {
      id: "missing",
      name: "Missing someone",
      re: words(["miss(?:ed)? (?:my|him|her|them)\\b", "missing (?:my|him|her|them)\\b", "longing", "reunit", "saw (?:my|him|her) again"]),
      note: "Missing someone, or seeing them again, is a common thread in dreams. It's often linked to love, longing, or a bond that matters.",
    },
  ];

  // ---- 1. Content categories (after Hall and Van de Castle) -----------------------------------------------
  var CATEGORIES = [
    {
      id: "characters",
      name: "Characters",
      groups: [
        { id: "family", name: "Family", re: words(["mom\\b", "mum\\b", "mother", "dad\\b", "father", "brother", "sister", "son\\b", "daughter", "wife", "husband", "grand(?:ma|pa|mother|father|parent)", "aunt", "uncle", "cousin", "parents", "family", "kids?\\b", "children"]) },
        { id: "friends", name: "Friends and people you know", re: words(["friend", "boss", "coworker", "co-worker", "neighbo", "teacher", "classmate", "roommate", "girlfriend", "boyfriend", "partner"]) },
        { id: "strangers", name: "Strangers", re: words(["stranger", "a man\\b", "a woman\\b", "a guy\\b", "a girl\\b", "someone", "somebody", "people\\b", "crowd", "men\\b", "women\\b", "figure"]) },
        { id: "animals", name: "Animals", re: THEMES.filter(function (t) { return t.id === "animals"; })[0].re },
        { id: "creatures", name: "Creatures", re: THEMES.filter(function (t) { return t.id === "creatures"; })[0].re },
      ],
    },
    {
      id: "social",
      name: "What happened between people",
      groups: [
        { id: "aggression", name: "Aggression", re: words(["fight", "fought", "hit\\b", "hitting", "punch", "attack", "kill", "shoot", "shot\\b", "stab", "yell", "scream(?:ed)? at", "argu", "threat", "chas(?:e|ed|ing)\\b", "hurt (?:me|him|her|them)", "angry at"]) },
        { id: "friendliness", name: "Friendliness", re: words(["hug", "help(?:ed|ing)?\\b", "comfort", "smil", "laugh(?:ed|ing)? with", "gift", "gave me", "held (?:my|me)", "holding (?:my|me)", "protect", "sav(?:e|ed) me", "kind\\b", "welcom"]) },
        { id: "sexuality", name: "Romance or sexuality", re: THEMES.filter(function (t) { return t.id === "sex"; })[0].re },
      ],
    },
    {
      id: "emotions",
      name: "Feelings",
      groups: [
        { id: "fear", name: "Fear or worry", re: words(["afraid", "scared", "scary", "terrif", "fear", "frighten", "anxi", "nervous", "panic", "worr", "dread", "creepy", "horror", "nightmare"]) },
        { id: "anger", name: "Anger", re: words(["angry", "anger", "mad\\b", "furious", "rage", "annoyed", "frustrat"]) },
        { id: "sadness", name: "Sadness", re: words(["sad\\b", "sadness", "cry", "cried", "crying", "tears", "grief", "griev", "lonely", "heartbr", "miss(?:ed|ing)? (?:my|him|her|them)"]) },
        { id: "happiness", name: "Happiness", re: words(["happy", "joy", "laugh", "excit", "fun\\b", "relie", "peaceful", "calm\\b", "love[ds]?\\b", "loving", "wonderful", "amazing", "beautiful"]) },
        { id: "confusion", name: "Confusion or strangeness", re: words(["confus", "strange", "weird", "bizarre", "didn'?t know", "don'?t know", "no idea", "made no sense", "surreal", "odd\\b"]) },
      ],
    },
    {
      id: "fortune",
      name: "Luck and outcomes",
      groups: [
        { id: "misfortune", name: "Misfortune", re: words(["accident", "injur", "hurt\\b", "bleed", "blood", "sick\\b", "ill\\b", "broke(?:n)?\\b", "crash", "fire\\b", "burn", "lost\\b", "stolen", "robbed"]) },
        { id: "goodfortune", name: "Good fortune", re: words(["found\\b", "lucky", "won\\b", "win\\b", "treasure", "gift", "surprise"]) },
        { id: "failure", name: "Failure", re: words(["fail", "couldn'?t", "can'?t", "too late", "missed\\b", "forgot", "didn'?t make it", "gave up"]) },
        { id: "success", name: "Success", re: words(["managed to", "succeed", "made it\\b", "passed\\b", "finally (?:got|made|found|reached)", "figured (?:it )?out", "solved"]) },
      ],
    },
    {
      id: "settings",
      name: "Where it happened",
      groups: [
        { id: "indoors", name: "Indoors", re: words(["house", "room", "school", "office", "building", "hallway", "store", "shop\\b", "hospital", "kitchen", "bedroom", "bathroom", "basement", "attic", "church", "mall", "hotel", "apartment"]) },
        { id: "outdoors", name: "Outdoors", re: words(["forest", "woods", "beach", "street", "road", "field", "ocean", "sea\\b", "mountain", "city", "sky", "park\\b", "desert", "island", "garden", "outside"]) },
        { id: "familiar", name: "A place you know", re: words(["my (?:house|home|room|school|work|office|street|town|parents)", "childhood home", "grew up", "old house", "old school"]) },
        { id: "unfamiliar", name: "A place you don't know", re: words(["never been", "didn'?t recogni", "unknown place", "strange place", "somewhere i", "a place i"]) },
      ],
    },
    {
      id: "objects",
      name: "Things in it",
      groups: [
        { id: "vehicles", name: "Vehicles", re: words(["car\\b", "cars\\b", "truck", "bus\\b", "train", "plane", "airplane", "boat", "ship", "bike", "motorcycle", "elevator"]) },
        { id: "body", name: "The body", re: words(["teeth", "tooth", "hair\\b", "eyes?\\b", "hands?\\b", "face\\b", "blood", "skin\\b", "legs?\\b", "body\\b"]) },
        { id: "clothing", name: "Clothes", re: words(["cloth", "dress\\b", "shirt", "shoes", "naked", "uniform", "jacket", "pants"]) },
        { id: "weapons", name: "Weapons", re: words(["gun", "knife", "knives", "sword", "weapon", "bomb", "rifle"]) },
        { id: "communication", name: "Phones and screens", re: words(["phone", "call(?:ed|ing)?\\b", "text(?:ed)?\\b", "message", "computer", "screen", "laptop", "email"]) },
        { id: "food", name: "Food", re: words(["food", "eat", "ate\\b", "dinner", "lunch", "breakfast", "cake", "pizza", "restaurant"]) },
      ],
    },
  ];

  var MIN_WORDS_FOR_THEMES = 3;

  function clean(text) {
    return String(text || "").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
  }

  function firstMatch(re, text) {
    var m = re.exec(text);
    return m ? m[0].trim() : null;
  }

  /**
   * The free reading of one dream: which common themes and which content categories its words touch.
   * Returns { themes: [{ id, name, note, word }], categories: [{ id, name, groups: [{ id, name, word }] }] }.
   */
  function analyze(text) {
    var t = clean(text);
    if (t.split(" ").length < MIN_WORDS_FOR_THEMES) return { themes: [], categories: [] };
    var themes = [];
    THEMES.forEach(function (th) {
      var w = firstMatch(th.re, t);
      if (w) themes.push({ id: th.id, name: th.name, note: th.note, word: w });
    });
    var categories = [];
    CATEGORIES.forEach(function (c) {
      var groups = [];
      c.groups.forEach(function (g) {
        var w = firstMatch(g.re, t);
        if (w) groups.push({ id: g.id, name: g.name, word: w });
      });
      if (groups.length) categories.push({ id: c.id, name: c.name, groups: groups });
    });
    return { themes: themes, categories: categories };
  }

  /**
   * Patterns across the whole journal: how many dreams touch each theme and each category group.
   * entries: [{ text }]. Returns { dreams, themes: [{ id, name, count }], groups: [{ category, id, name, count }],
   * feelings: { negative, positive } } with themes and groups sorted by count, most first.
   */
  function patterns(entries) {
    var list = (entries || []).filter(function (e) { return e && clean(e.text); });
    var themeCount = {};
    var groupCount = {};
    var neg = 0;
    var pos = 0;
    list.forEach(function (e) {
      var a = analyze(e.text);
      a.themes.forEach(function (th) { themeCount[th.id] = (themeCount[th.id] || 0) + 1; });
      var hasNeg = false;
      var hasPos = false;
      a.categories.forEach(function (c) {
        c.groups.forEach(function (g) {
          var key = c.id + "/" + g.id;
          groupCount[key] = (groupCount[key] || 0) + 1;
          if (c.id === "emotions") {
            if (g.id === "happiness") hasPos = true;
            else if (g.id !== "confusion") hasNeg = true;
          }
        });
      });
      if (hasNeg) neg++;
      if (hasPos) pos++;
    });
    var themes = THEMES.filter(function (th) { return themeCount[th.id]; })
      .map(function (th) { return { id: th.id, name: th.name, count: themeCount[th.id] }; })
      .sort(function (a, b) { return b.count - a.count; });
    var groups = [];
    CATEGORIES.forEach(function (c) {
      c.groups.forEach(function (g) {
        var n = groupCount[c.id + "/" + g.id];
        if (n) groups.push({ category: c.name, id: g.id, name: g.name, count: n });
      });
    });
    groups.sort(function (a, b) { return b.count - a.count; });
    return { dreams: list.length, themes: themes, groups: groups, feelings: { negative: neg, positive: pos } };
  }

  var api = { analyze: analyze, patterns: patterns, THEMES: THEMES, CATEGORIES: CATEGORIES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DreamThemes = api;
})(typeof window !== "undefined" ? window : this);
