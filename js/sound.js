(function () {
  'use strict';

  var btn = document.getElementById('sound');
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!btn || !AC) return;

  var LEVEL = 0.55;
  var THROTTLE_MS = 700;
  // Pad: open A add9 voicing, [frequency, level, swell rate in Hz].
  var PAD = [
    [110.0, 0.034, 0.031],
    [164.81, 0.028, 0.047],
    [220.0, 0.022, 0.023],
    [277.18, 0.016, 0.059],
    [329.63, 0.013, 0.037],
    [493.88, 0.008, 0.071]
  ];
  // Chimes: semitones above A4, and seconds between notes.
  var MOTIFS = {
    portrait: { notes: [4, 7, 12], gap: 0.26 },
    moon: { notes: [19, 14], gap: 0.55 },
    sky: { notes: [9, 12, 16, 19], gap: 0.15 },
    projects: { notes: [0, 7, 14], gap: 0.21 },
    home: { notes: [7, 4, 0], gap: 0.32 }
  };

  var ctx = null, master = null, chimes = null;
  var on = !window.matchMedia('(pointer: coarse), (hover: none)').matches;
  var timer = 0, lastChime = 0;
  var live = new Set();

  function impulse(seconds) {
    var n = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    }
    return buf;
  }

  function node(make, params, dest) {
    var n = make.call(ctx);
    for (var k in params) n[k].value = params[k];
    if (dest) n.connect(dest);
    return n;
  }

  function osc(type, freq, detune, dest) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(dest);
    o.start();
    return o;
  }

  function build() {
    master = node(ctx.createGain, { gain: 0 }, ctx.destination);

    var reverb = ctx.createConvolver();
    reverb.buffer = impulse(3.2);
    reverb.connect(master);

    var warm = node(ctx.createBiquadFilter, { frequency: 850, Q: 0.3 }, master);
    warm.connect(node(ctx.createGain, { gain: 0.6 }, reverb));
    osc('sine', 0.017, 0, node(ctx.createGain, { gain: 280 }, warm.frequency));

    PAD.forEach(function (v, i) {
      var voice = node(ctx.createGain, { gain: v[1] }, warm);
      var type = i < 3 ? 'triangle' : 'sine';
      osc(type, v[0], -4, voice);
      osc(type, v[0], 4, voice);
      osc('sine', v[2], 0, node(ctx.createGain, { gain: v[1] * 0.7 }, voice.gain));
    });

    chimes = node(ctx.createGain, { gain: 1 }, master);
    var echo = node(ctx.createDelay, { delayTime: 0.41 }, null);
    var damp = node(ctx.createBiquadFilter, { frequency: 1800 }, echo);
    var feedback = node(ctx.createGain, { gain: 0.38 }, damp);
    echo.connect(feedback);
    chimes.connect(damp);
    echo.connect(node(ctx.createGain, { gain: 0.35 }, master));
    chimes.connect(node(ctx.createGain, { gain: 0.7 }, reverb));
  }

  function note(freq, t, vel) {
    var g = node(ctx.createGain, { gain: 0 }, chimes);
    var shimmer = node(ctx.createGain, { gain: 0.22 }, g);
    var a = ctx.createOscillator(), b = ctx.createOscillator();
    a.frequency.value = freq;
    b.frequency.value = freq * 2.76;
    a.connect(g);
    b.connect(shimmer);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.012);
    g.gain.setTargetAtTime(0, t + 0.012, 0.42);
    shimmer.gain.setTargetAtTime(0, t, 0.14);
    live.add(a).add(b);
    a.onended = function () {
      g.disconnect();
      live.delete(a);
      live.delete(b);
    };
    a.start(t); b.start(t);
    a.stop(t + 3); b.stop(t + 3);
  }

  function chime(e) {
    var m = MOTIFS[e && e.detail];
    var now = Date.now();
    if (!m || !on || !chimes || ctx.state !== 'running' || now - lastChime < THROTTLE_MS) return;
    lastChime = now;
    try {
      var t = ctx.currentTime + 0.03;
      m.notes.forEach(function (semi, i) {
        note(440 * Math.pow(2, semi / 12), t + i * m.gap, 0.05 - i * 0.006);
      });
    } catch (err) { /* a dropped chime is harmless */ }
  }

  function fade(to, tc) {
    var g = master.gain, t = ctx.currentTime;
    if (g.cancelScheduledValues) g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, tc);
  }

  async function wake() {
    clearTimeout(timer);
    if (document.hidden) return;
    try {
      if (!ctx) ctx = new AC();
      if (ctx.state !== 'running') {
        try { await ctx.resume(); } catch (err) {
          if (err.name !== 'NotAllowedError') {
            on = false;
            sleep();
          }
          return;
        }
      }
      if (!on || document.hidden || ctx.state !== 'running') return;
      if (!master) build();
      fade(LEVEL, 1.4);
      btn.setAttribute('aria-pressed', 'true');
    } catch (err) { fail(); }
  }

  function sleep() {
    clearTimeout(timer);
    btn.setAttribute('aria-pressed', 'false');
    if (!master) return;
    try { fade(0, 0.22); } catch (err) { /* suspend below still silences */ }
    timer = setTimeout(function () {
      live.forEach(function (o) { try { o.stop(); } catch (err) { /* already stopped */ } });
      if (ctx && ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(function () {});
    }, 1200);
  }

  function fail() {
    clearTimeout(timer);
    on = false;
    if (ctx) {
      try { Promise.resolve(ctx.close()).catch(function () {}); } catch (e) { /* already closed */ }
      ctx = master = chimes = null;
      live.clear();
    }
    btn.hidden = true;
  }

  btn.addEventListener('click', function () {
    on = btn.getAttribute('aria-pressed') !== 'true';
    if (on) wake(); else sleep();
  });
  // Browsers may keep the context suspended until a trusted gesture.
  function unlock(e) {
    if (!on || btn.contains(e.target) || (master && ctx.state === 'running')) return;
    wake();
  }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('pointerup', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('click', unlock, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) sleep(); else if (on) wake();
  });
  window.addEventListener('chime', chime);

  btn.hidden = false;
  if (on) wake();
})();
