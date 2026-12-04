/*
 * Victis Sleep: the sleep sounds, made in code. No audio files, no licences to track, no internet.
 *
 * Each sound is rendered once, the first time it's picked, into a short stereo loop (12 to 30 seconds) whose end is
 * crossfaded into its start, so it repeats with no click. Rendering is plain maths on numbers, so it also runs in
 * Node for the tests. In the app, SleepMixer plays up to five loops at once through Web Audio, each with its own
 * volume, and a sleep timer that fades everything out and stops it on the audio clock itself, so the sound really
 * ends at zero even with the screen off.
 */
(function (root) {
  "use strict";

  // ---- Building blocks ------------------------------------------------------------------------------------
  // A small seeded random source, so a sound renders the same every time (and the tests can check it).
  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function white(r) { return r() * 2 - 1; }
  // Pink noise (Paul Kellet's filter): softer than white, like steady rain.
  function pinkGen(r) {
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    return function () {
      var w = white(r);
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      var out = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      return out * 0.11;
    };
  }
  // Brown noise: deeper still, like a distant waterfall.
  function brownGen(r) {
    var last = 0;
    return function () {
      last = (last + 0.02 * white(r)) / 1.02;
      return last * 3.5;
    };
  }
  function onePoleLP(cutoff, sr) {
    var a = Math.exp(-2 * Math.PI * cutoff / sr), y = 0;
    return function (x) { y = (1 - a) * x + a * y; return y; };
  }
  function onePoleHP(cutoff, sr) {
    var lp = onePoleLP(cutoff, sr);
    return function (x) { return x - lp(x); };
  }
  // A band-pass filter whose centre can move (RBJ biquad, constant peak gain).
  function bandPass(sr, q) {
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return function (x, freq) {
      var w = 2 * Math.PI * freq / sr, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
      var b0 = alpha / a0, b2 = -alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
      var y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
  }

  // ---- The sounds -----------------------------------------------------------------------------------------
  // Each maker gets (sampleRate, length in samples, random source, channel) and returns one channel. Left and right
  // are made with different random seeds, so the sound is wide rather than coming from the middle.
  var MAKERS = {
    white: function (sr, n, r) {
      var out = new Float32Array(n);
      for (var i = 0; i < n; i++) out[i] = white(r) * 0.5;
      return out;
    },
    pink: function (sr, n, r) {
      var p = pinkGen(r), out = new Float32Array(n);
      for (var i = 0; i < n; i++) out[i] = p();
      return out;
    },
    brown: function (sr, n, r) {
      var b = brownGen(r), out = new Float32Array(n);
      for (var i = 0; i < n; i++) out[i] = b();
      return out;
    },
    rain: function (sr, n, r) {
      // Soft pink hiss with drops: tiny bright clicks at random.
      var p = pinkGen(r), hp = onePoleHP(400, sr), out = new Float32Array(n), drop = 0, dropEnv = 0;
      var dropLp = onePoleLP(3500, sr);
      for (var i = 0; i < n; i++) {
        if (r() < 28 / sr) { dropEnv = 0.25 + r() * 0.5; }
        dropEnv *= 0.992;
        drop = dropLp(white(r) * dropEnv);
        out[i] = hp(p()) * 0.8 + drop * 0.35;
      }
      return out;
    },
    heavyrain: function (sr, n, r) {
      var p = pinkGen(r), b = brownGen(r), out = new Float32Array(n), dropEnv = 0, dropLp = onePoleLP(5000, sr);
      for (var i = 0; i < n; i++) {
        if (r() < 140 / sr) dropEnv = 0.2 + r() * 0.6;
        dropEnv *= 0.985;
        out[i] = p() * 1.1 + b() * 0.5 + dropLp(white(r) * dropEnv) * 0.3;
      }
      return out;
    },
    wind: function (sr, n, r) {
      // Deep noise through a slowly sweeping filter, with gusts.
      var b = brownGen(r), p = pinkGen(r), bp = bandPass(sr, 0.9), out = new Float32Array(n);
      var ph1 = r() * 6.28, ph2 = r() * 6.28;
      for (var i = 0; i < n; i++) {
        var t = i / sr;
        var gust = 0.55 + 0.45 * Math.sin(2 * Math.PI * t / 9.7 + ph1) * Math.sin(2 * Math.PI * t / 23 + ph2);
        var f = 260 + 340 * (0.5 + 0.5 * Math.sin(2 * Math.PI * t / 13 + ph2));
        out[i] = (bp(p() * 3, f) * 1.4 + b() * 0.35) * gust;
      }
      return out;
    },
    surf: function (sr, n, r) {
      // Waves roll in and out about every 9 seconds; the loop holds a whole number of them.
      var b = brownGen(r), p = pinkGen(r), lp = onePoleLP(900, sr), out = new Float32Array(n);
      var period = (n / sr) / Math.max(1, Math.round((n / sr) / 9));
      for (var i = 0; i < n; i++) {
        var t = (i / sr) % period / period;
        var swell = Math.pow(Math.sin(Math.PI * t), 2);
        var wash = t > 0.35 ? Math.exp(-(t - 0.35) * 6) : 0;
        out[i] = lp(b() * 0.6 + p() * 1.4) * (0.25 + swell) + p() * wash * 0.35;
      }
      return out;
    },
    heartbeat: function (sr, n, r, ch) {
      // A slow resting heartbeat, 60 beats a minute: lub, then dub.
      var out = new Float32Array(n), beat = sr;
      for (var i = 0; i < n; i++) {
        var k = i % beat, v = 0;
        var t1 = k / sr, t2 = (k - 0.28 * sr) / sr;
        if (t1 < 0.18) v += Math.sin(2 * Math.PI * 52 * t1) * Math.exp(-t1 * 26) * 0.9;
        if (t2 > 0 && t2 < 0.16) v += Math.sin(2 * Math.PI * 64 * t2) * Math.exp(-t2 * 30) * 0.6;
        out[i] = v * (ch ? 0.92 : 1);
      }
      return out;
    },
    fan: function (sr, n, r) {
      // A box fan: soft rushing air, a low motor hum and a gentle blade beat.
      var b = brownGen(r), p = pinkGen(r), lp = onePoleLP(1400, sr), out = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var t = i / sr;
        var blade = 1 + 0.05 * Math.sin(2 * Math.PI * 8 * t);
        out[i] = (lp(p() * 1.6) + b() * 0.4) * blade + Math.sin(2 * Math.PI * 60 * t) * 0.025 + Math.sin(2 * Math.PI * 120 * t) * 0.012;
      }
      return out;
    },
    crickets: function (sr, n, r) {
      // A few crickets chirping at their own pace over a quiet night.
      var out = new Float32Array(n), p = pinkGen(r), lp = onePoleLP(600, sr);
      var bugs = [];
      for (var c = 0; c < 3; c++) bugs.push({ f: 4200 + r() * 900, every: 0.7 + r() * 0.5, off: r(), amp: 0.08 + r() * 0.07 });
      for (var i = 0; i < n; i++) {
        var t = i / sr, v = lp(p()) * 0.25;
        for (var j = 0; j < bugs.length; j++) {
          var bg = bugs[j], k = ((t / bg.every + bg.off) % 1) * bg.every;
          if (k < 0.12) {
            var pulse = Math.sin(Math.PI * ((k % 0.04) / 0.04));
            v += Math.sin(2 * Math.PI * bg.f * t) * pulse * pulse * bg.amp;
          }
        }
        out[i] = v;
      }
      return out;
    },
    campfire: function (sr, n, r) {
      // A low crackling fire: a warm rumble with random snaps and pops.
      var b = brownGen(r), lp = onePoleLP(300, sr), hp = onePoleHP(1800, sr), out = new Float32Array(n), env = 0;
      for (var i = 0; i < n; i++) {
        if (r() < 6 / sr) env = 0.4 + r() * 0.8;
        env *= 0.97;
        out[i] = lp(b()) * 1.3 + hp(white(r) * env) * 0.9;
      }
      return out;
    },
    thunder: function (sr, n, r) {
      // Far-off thunder: a low bed of rain with a slow rumble rolling through now and then.
      var b = brownGen(r), p = pinkGen(r), lp = onePoleLP(160, sr), hp = onePoleHP(300, sr), out = new Float32Array(n);
      var events = [], secs = n / sr;
      for (var t0 = 2 + r() * 3; t0 < secs - 8; t0 += 9 + r() * 6) events.push({ at: t0, len: 4 + r() * 3, amp: 0.7 + r() * 0.5 });
      for (var i = 0; i < n; i++) {
        var t = i / sr, roll = 0;
        for (var j = 0; j < events.length; j++) {
          var e = events[j], u = (t - e.at) / e.len;
          if (u > 0 && u < 1) roll += e.amp * Math.pow(Math.sin(Math.PI * Math.sqrt(u)), 2);
        }
        out[i] = hp(p()) * 0.35 + lp(b() * 4) * (0.15 + roll);
      }
      return out;
    },
    stream: function (sr, n, r) {
      // A small stream: bright running water with a bubbling flutter.
      var p = pinkGen(r), bp = bandPass(sr, 1.4), out = new Float32Array(n), bub = 0, bubF = 600, bubT = 0;
      for (var i = 0; i < n; i++) {
        if (r() < 9 / sr) { bub = 0.3 + r() * 0.3; bubF = 500 + r() * 900; bubT = 0; }
        bub *= 0.9994; bubT += 1 / sr;
        var flutter = 0.7 + 0.3 * Math.sin(2 * Math.PI * (3 + r() * 0.2) * i / sr);
        out[i] = bp(p() * 3, 1100) * flutter + Math.sin(2 * Math.PI * bubF * (1 + bubT * 3) * bubT) * bub * 0.12;
      }
      return out;
    },
  };

  // The thirteen sounds, in the order they're shown. `seconds` is the loop length; `vol` is the starting volume.
  var SOUNDS = [
    { id: "rain", name: "Light rain", seconds: 20, vol: 0.7 },
    { id: "heavyrain", name: "Heavy rain", seconds: 20, vol: 0.55 },
    { id: "thunder", name: "Distant thunder", seconds: 30, vol: 0.6 },
    { id: "surf", name: "Ocean surf", seconds: 27, vol: 0.6 },
    { id: "stream", name: "Stream", seconds: 20, vol: 0.55 },
    { id: "wind", name: "Wind", seconds: 26, vol: 0.6 },
    { id: "crickets", name: "Night crickets", seconds: 24, vol: 0.5 },
    { id: "campfire", name: "Campfire", seconds: 20, vol: 0.6 },
    { id: "fan", name: "Fan hum", seconds: 12, vol: 0.6 },
    { id: "heartbeat", name: "Heartbeat", seconds: 12, vol: 0.55 },
    { id: "white", name: "White noise", seconds: 12, vol: 0.35 },
    { id: "pink", name: "Pink noise", seconds: 12, vol: 0.5 },
    { id: "brown", name: "Brown noise", seconds: 12, vol: 0.6 },
  ];
  var MAX_LAYERS = 5;

  function seedOf(id, ch) {
    var h = 2166136261;
    for (var i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h ^ (ch ? 0x9e3779b9 : 0)) >>> 0;
  }

  /**
   * Renders one sound into a seamless loop: { left, right, sampleRate, seconds }. The maker runs a little longer
   * than the loop, and that extra tail is crossfaded (equal power) into the start, so the loop's last sample leads
   * straight into its first.
   */
  function render(id, sampleRate, secondsOverride) {
    var def = null;
    for (var i = 0; i < SOUNDS.length; i++) if (SOUNDS[i].id === id) def = SOUNDS[i];
    if (!def) throw new Error("No such sound: " + id);
    var sr = sampleRate || 48000;
    var seconds = secondsOverride || def.seconds;
    var n = Math.round(sr * seconds);
    var xf = id === "heartbeat" ? 0 : Math.round(sr * 1.5);
    var chans = [];
    for (var ch = 0; ch < 2; ch++) {
      var raw = MAKERS[id](sr, n + xf, rng(seedOf(id, ch)), ch);
      var out = new Float32Array(n);
      for (var k = 0; k < n; k++) out[k] = raw[k];
      for (var j = 0; j < xf; j++) {
        var a = j / xf;
        out[j] = raw[n + j] * Math.cos(a * Math.PI / 2) + raw[j] * Math.sin(a * Math.PI / 2);
      }
      chans.push(out);
    }
    // Same loudness for every sound: scale so the loudest moment is at 0.6.
    var peak = 0;
    for (var c = 0; c < 2; c++) for (var m = 0; m < n; m++) { var v = Math.abs(chans[c][m]); if (v > peak) peak = v; }
    var g = peak > 0 ? 0.6 / peak : 1;
    for (c = 0; c < 2; c++) for (m = 0; m < n; m++) chans[c][m] *= g;
    return { left: chans[0], right: chans[1], sampleRate: sr, seconds: seconds };
  }

  /** When a timer of `seconds` should start fading and when it ends, both in seconds from now. */
  function fadePlan(seconds, fadeSeconds) {
    var fade = Math.min(fadeSeconds == null ? 120 : fadeSeconds, seconds);
    return { fadeStart: Math.max(0, seconds - fade), end: seconds };
  }

  // ---- Playback (browser and app only) --------------------------------------------------------------------
  /**
   * Up to five sounds at once, each with its own volume, and a sleep timer that fades out over two minutes and
   * stops on the audio clock. All of the timing is scheduled inside Web Audio, so it doesn't depend on the page's
   * timers, which slow right down when the screen is off.
   */
  function SleepMixer() {
    this.ctx = null;
    this.master = null;
    this.layers = {}; // id -> { gain, src, volume }
    this.cache = {};
    this.volume = 0.8;
    this.endsAt = 0; // ms, 0 when no timer
    this.timerSeconds = 0;
    this.onEnd = null;
    this._endTimer = null;
    this._token = 0;
  }
  SleepMixer.prototype._ensure = function () {
    if (this.ctx) return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) throw new Error("This browser can't play sounds.");
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
  };
  SleepMixer.prototype._buffer = function (id) {
    if (this.cache[id]) return this.cache[id];
    var r = render(id, this.ctx.sampleRate);
    var buf = this.ctx.createBuffer(2, r.left.length, r.sampleRate);
    buf.copyToChannel(r.left, 0);
    buf.copyToChannel(r.right, 1);
    this.cache[id] = buf;
    return buf;
  };
  SleepMixer.prototype._startLayer = function (id, volume) {
    var ctx = this.ctx, now = ctx.currentTime;
    var gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 3); // a 3-second fade in
    gain.connect(this.master);
    var src = ctx.createBufferSource();
    src.buffer = this._buffer(id);
    src.loop = true;
    src.connect(gain);
    // Start each layer at a different point in its loop, so two layers never line up.
    src.start(now, Math.random() * src.buffer.duration);
    if (this.endsAt) src.stop(now + Math.max(0.1, (this.endsAt - Date.now()) / 1000) + 0.05);
    this.layers[id] = { gain: gain, src: src, volume: volume };
  };
  SleepMixer.prototype.ids = function () {
    // The timer's tidy-up runs on a page timer, which can fire late with the screen off. Once the audio clock has
    // stopped the sound, don't keep reporting layers that are already silent (tapping one would do nothing).
    if (this.endsAt && Date.now() > this.endsAt + 300 && this._token === this._endToken) this._ended();
    return Object.keys(this.layers);
  };
  SleepMixer.prototype.playing = function () { return this.ids().length > 0; };
  /** Adds a sound. Returns false if five are already playing. */
  SleepMixer.prototype.add = function (id, volume) {
    var def = SOUNDS.filter(function (s) { return s.id === id; })[0];
    if (!def) return false; // not one of the 13 (a mix from an old or edited backup): skip it rather than throw
    if (this.ids().indexOf(id) >= 0) return true;
    if (this.ids().length >= MAX_LAYERS) return false;
    this._ensure();
    if (this.ctx.state !== "running") this.ctx.resume();
    var v = Number(volume);
    this._startLayer(id, volume == null || !isFinite(v) ? def.vol : Math.max(0, Math.min(1, v)));
    return true;
  };
  SleepMixer.prototype.remove = function (id) {
    var l = this.layers[id];
    if (!l) return;
    var now = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(now);
    l.gain.gain.setValueAtTime(l.gain.gain.value, now);
    l.gain.gain.linearRampToValueAtTime(0, now + 0.6);
    try { l.src.stop(now + 0.7); } catch (e) {}
    delete this.layers[id];
    if (!this.playing()) this.clearTimer();
  };
  SleepMixer.prototype.setLayerVolume = function (id, v) {
    var l = this.layers[id];
    if (!l) return;
    l.volume = v;
    var now = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(now);
    l.gain.gain.setTargetAtTime(v, now, 0.05);
  };
  SleepMixer.prototype.setVolume = function (v) {
    this.volume = v;
    if (!this.master || this.endsAt) return;
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  };
  SleepMixer.prototype.stopAll = function () {
    var self = this;
    this.ids().forEach(function (id) { self.remove(id); });
    this.clearTimer();
  };
  /**
   * Sleep timer: plays for `seconds`, fades out over the last `fadeSeconds` (two minutes unless set), then every
   * sound stops. 0 means all night: no timer.
   */
  SleepMixer.prototype.setTimer = function (seconds, fadeSeconds) {
    this.clearTimer();
    if (!seconds || !this.ctx) return;
    var self = this, ctx = this.ctx, now = ctx.currentTime, plan = fadePlan(seconds, fadeSeconds);
    var token = ++this._token;
    this._endToken = token;
    this.timerSeconds = seconds;
    this.endsAt = Date.now() + seconds * 1000;
    var g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(this.volume, now);
    g.setValueAtTime(this.volume, now + plan.fadeStart);
    g.linearRampToValueAtTime(0.0001, now + plan.end);
    this.ids().forEach(function (id) { try { self.layers[id].src.stop(now + plan.end + 0.05); } catch (e) {} });
    // Tidy up once it has ended (the audio has already stopped on its own by then).
    this._endTimer = setTimeout(function () {
      if (token !== self._token) return;
      self._ended();
    }, seconds * 1000 + 300);
  };
  /** The timer has run out (the audio already stopped on the audio clock): forget the layers and let go of audio. */
  SleepMixer.prototype._ended = function () {
    this._token++;
    if (this._endTimer) clearTimeout(this._endTimer);
    this._endTimer = null;
    this.layers = {};
    this.endsAt = 0;
    this.timerSeconds = 0;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    // Nothing is playing now: let go of the audio stream until a sound is picked again.
    try { this.ctx.suspend(); } catch (e) {}
    if (this.onEnd) this.onEnd();
  };
  /** Turns the timer off and keeps the sounds going at full volume (they're restarted, since a stop can't be undone). */
  SleepMixer.prototype.clearTimer = function () {
    this._token++;
    if (this._endTimer) clearTimeout(this._endTimer);
    this._endTimer = null;
    var had = this.endsAt;
    this.endsAt = 0;
    this.timerSeconds = 0;
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.volume, now);
    if (had) {
      var self = this, keep = {};
      this.ids().forEach(function (id) { keep[id] = self.layers[id].volume; try { self.layers[id].src.stop(); } catch (e) {} });
      this.layers = {};
      Object.keys(keep).forEach(function (id) { self._startLayer(id, keep[id]); });
    }
  };
  /** For checks: what's playing and how loud the master is right now. */
  SleepMixer.prototype.state = function () {
    return {
      layers: this.ids(),
      master: this.master ? this.master.gain.value : 0,
      endsAt: this.endsAt,
      running: !!this.ctx && this.ctx.state === "running",
      audioTime: this.ctx ? this.ctx.currentTime : 0,
    };
  };

  var api = { SOUNDS: SOUNDS, MAX_LAYERS: MAX_LAYERS, render: render, fadePlan: fadePlan, SleepMixer: SleepMixer };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SleepSounds = api;
})(typeof window !== "undefined" ? window : this);
