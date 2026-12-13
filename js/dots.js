// The artwork is made of tiles that become individual particles in motion.
(function () {
  var root = document.documentElement;
  var canvas = document.getElementById('cosmos');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var store = window.ART = window.ART || {};

  function current() {
    // Strip the empty fragment from the Back link and older bookmarks without reloading.
    if (!location.hash && location.href.endsWith('#')) {
      history.replaceState(history.state, '', location.href.slice(0, -1));
    }
    return location.hash === '#projects' ? 'projects' : 'home';
  }

  function retitle() {
    var section = document.querySelector('.view-' + view);
    if (section && section.dataset.title) document.title = section.dataset.title;
  }

  var view = current();
  var portraitAt = -10;
  function chime(name) {
    window.dispatchEvent(new CustomEvent('chime', { detail: name }));
  }
  root.dataset.view = view;
  root.classList.toggle('settled', reduced.matches);
  retitle();

  var layers = Array.prototype.map.call(document.querySelectorAll('img.art[data-art]'), function (img, n) {
    var spin = (img.dataset.spin || '').split(',').map(Number);
    return {
      img: img,
      name: img.dataset.art,
      views: (img.dataset.view || '').split(' '),
      // centre x, centre y from the top, radius, squash, tilt in degrees, turns per second,
      // density limit, inner radius, pulse depth
      spin: spin.length >= 6 ? spin : null,
      // where the picture starts to light up, and the spot that comes last (x, y, radius, rise)
      origin: img.dataset.origin ? img.dataset.origin.split(',').map(Number) : spin.length >= 6 ? spin : [0.5, 0.5],
      late: img.dataset.late ? img.dataset.late.split(',').map(Number) : null,
      stars: +img.dataset.stars || 0,
      // The portrait scrolls with the text, independently of the fixed figures.
      inflow: !!img.closest('.view'),
      seed: 13.7 * (n + 1),
      tex: null,
      asked: false,
      t: 0,
      slow: true,
      rect: new Float32Array(4),
      cols: 1,
      rows: 1,
      gain: 1,
      lod: 0,
      sharp: 0
    };
  });

  function shown(layer) {
    return layer.views.indexOf(view) >= 0;
  }

  function enabled(layer) {
    return layer.inflow || getComputedStyle(layer.img).display !== 'none';
  }

  // Gives the layer's image its picture, fetching the script that holds it when needed.
  function fetchArt(layer, done) {
    if (layer.asked || !enabled(layer)) return;
    layer.asked = true;
    function have() {
      var img = layer.img;
      if (!store[layer.name]) return;
      img.src = store[layer.name];
      var decoded = img.decode ? img.decode() : new Promise(function (ok) { img.onload = ok; });
      decoded.catch(function () {}).then(function () { done(layer); });
    }
    if (store[layer.name]) return have();
    var script = document.createElement('script');
    script.src = layer.img.dataset.src;
    script.onload = have;
    document.head.appendChild(script);
  }

  var measure = function () {}, wake = measure, arrived = measure, pair = measure;
  var swap = 0;

  function showView() {
    clearTimeout(swap);
    swap = 0;
    root.dataset.view = view;
    more();
    root.classList.remove('leaving');
    root.classList.toggle('settled', reduced.matches);
    root.style.setProperty('--lead', 'var(--switch-delay, 0.9s)');
    retitle();
    window.scrollTo(0, 0);
    measure();
    wakeSky();
  }

  function route() {
    var next = current();
    if (next === view) return;
    var figures = layers.filter(function (l) { return !l.inflow; });
    var before = figures.filter(shown);
    view = next;
    chime(view);
    portraitAt = wishAt = skyAt = -10;
    var after = figures.filter(shown);
    pair(before.filter(function (l) { return after.indexOf(l) < 0; }),
      after.filter(function (l) { return before.indexOf(l) < 0; }));
    layers.forEach(function (layer) { layer.slow = false; });
    if (reduced.matches) showView();
    else {
      root.classList.add('leaving');
      clearTimeout(swap);
      swap = setTimeout(showView, 240);
    }
    layers.forEach(function (layer) { if (shown(layer)) fetchArt(layer, arrived); });
    wake();
  }
  window.addEventListener('hashchange', route);

  // The project list has no scrollbar, so it is marked while more of it lies below.
  var list = document.querySelector('.projects');
  function more() {
    if (list) list.toggleAttribute('data-more', list.scrollHeight - list.scrollTop - list.clientHeight > 8);
  }
  if (list) list.addEventListener('scroll', more, { passive: true });
  window.addEventListener('resize', more);
  window.addEventListener('load', more);
  more();

  var sky = document.querySelector('.sky');
  var pen = sky.getContext('2d');
  var portrait = document.querySelector('.portrait');
  var moon = document.querySelector('.moon');
  var cursor = { x: -500, y: -500, active: false };
  var foreground = 'button, a, h1, .bio, .project, .social';
  var wishAt = -10, skyAt = -10, nextMeteor = 6, meteors = [];
  var stars = Array.from({ length: 240 }, function () {
    return { x: Math.random(), y: Math.random(), depth: Math.random(), phase: Math.random() * 6.28, light: 0 };
  });

  function point(x, y, size, opacity) {
    pen.globalAlpha = opacity;
    pen.fillStyle = '#ffedc3';
    pen.beginPath();
    pen.arc(x, y, size, 0, 2 * Math.PI);
    pen.fill();
    if (size < 1.35) return;
    pen.globalAlpha = opacity * 0.58;
    pen.fillRect(x - 4 * size, y - 0.4, 8 * size, 0.8);
    pen.fillRect(x - 0.4, y - 4 * size, 0.8, 8 * size);
    var glow = pen.createRadialGradient(x, y, 0, x, y, 10 * size);
    glow.addColorStop(0, '#ffda88b0');
    glow.addColorStop(0.32, '#ffda8830');
    glow.addColorStop(1, '#ffc57e00');
    pen.fillStyle = glow;
    pen.fillRect(x - 10 * size, y - 10 * size, 20 * size, 20 * size);
  }

  function connect(points, opacity) {
    if (!points.length) return;
    pen.strokeStyle = '#bbd1fb';
    pen.lineWidth = 0.8;
    pen.globalAlpha = 0.54 * opacity;
    pen.beginPath();
    points.forEach(function (p) { pen.lineTo(p.x, p.y); });
    pen.stroke();
    points.forEach(function (p, i) { point(p.x, p.y, i % 3 ? 1.3 : 2.1, opacity); });
  }

  function meteor(start, x, y, dx, dy) {
    meteors.push({ start: start, x: x, y: y, dx: dx, dy: dy, duration: 0.9 + Math.random() * 0.6 });
  }

  function trail(m, now) {
    var t = (now - m.start) / m.duration;
    if (t < 0) return true;
    if (t >= 1) return false;
    var f = 1 - (1 - t) * (1 - t);
    var x = m.x + f * m.dx, y = m.y + f * m.dy;
    var tail = Math.min(0.32, f) * (1 - t);
    var a = x - m.dx * tail, b = y - m.dy * tail;
    var gradient = pen.createLinearGradient(a, b, x, y);
    gradient.addColorStop(0, '#91b5ff00');
    gradient.addColorStop(0.7, '#ffd39aba');
    gradient.addColorStop(1, '#fff5df');
    var glow = Math.sin(t * Math.PI);
    pen.globalAlpha = glow;
    pen.strokeStyle = gradient;
    pen.lineWidth = 1.6;
    pen.beginPath();
    pen.moveTo(a, b);
    pen.lineTo(x, y);
    pen.stroke();
    for (var i = 1; i < 25; i++) {
      var s = i / 25;
      point(x - s * tail * m.dx, y - s * tail * m.dy + s * 9 * Math.sin(i * 43 + t * 6), 0.7, (1 - s) * glow);
    }
    point(x, y, 2, glow);
    return true;
  }

  var lastSky = 0, skyFrame = 0;

  function glint(layer, strength, shoreline) {
    var rect = layer.rect, spot = shoreline ? layer.origin : layer.late || layer.origin;
    var x = (rect[0] + rect[2] * spot[0]) / dpr;
    var y = (height - rect[1] - rect[3] * (1 - spot[1])) / dpr;
    var reach = (layer.late ? Math.min(85, rect[3] / dpr * 0.2) : Math.min(125, rect[2] / dpr * 0.6)) * strength;
    if (shoreline) {
      pen.save();
      pen.translate(x, y);
      pen.scale(2.4, 0.48);
      x = y = 0;
    }
    var flare = pen.createRadialGradient(x, y, 0, x, y, reach);
    flare.addColorStop(0, '#fff7d8');
    flare.addColorStop(0.08, '#ffdfa084');
    flare.addColorStop(0.35, '#d3997038');
    flare.addColorStop(1, '#ffcb7900');
    pen.globalAlpha = strength;
    pen.fillStyle = flare;
    pen.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
    pen.fillRect(x - reach, y - 0.6, reach * 2, 1.2);
    point(x, y, 3.8, strength);
    if (shoreline) pen.restore();
  }

  function drawSky(ms) {
    skyFrame = 0;
    var still = reduced.matches;
    var now = (still ? performance.now() : ms) / 1000;
    var age = now - portraitAt, wish = now - wishAt;
    if (!still) skyFrame = requestAnimationFrame(drawSky);
    if (ms - lastSky < 30 && skyFrame) return;
    lastSky = ms;
    var w = innerWidth, h = innerHeight, scale = Math.min(devicePixelRatio, 2);
    if (sky.width !== Math.round(w * scale) || sky.height !== Math.round(h * scale)) {
      sky.width = Math.round(w * scale);
      sky.height = Math.round(h * scale);
    }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, w, h);
    if (live && !still && clock < 2.1) {
      layers.forEach(function (layer) {
        if (!shown(layer) || !layer.rect[2] || (!layer.slow && !layer.late)) return;
        var shoreline = layer.late && clock < 1;
        var peak = shoreline ? 0.51 : layer.late ? 1.53 : 0.36;
        var strength = Math.max(0, 1 - Math.abs(clock - peak) / 0.45);
        if (strength > 0) glint(layer, strength * strength * (3 - 2 * strength), shoreline);
      });
    }
    var text = document.querySelector('.view-' + root.dataset.view + ' .content').getBoundingClientRect();
    var top = root.dataset.view === 'home' ? document.querySelector('.view-home h1').getBoundingClientRect().top : text.top;
    var close = [], count = Math.min(stars.length, Math.ceil(w * h / 5300));
    var pulse = !still && now - skyAt < 1.6;
    for (var i = 0; i < count; i++) {
      var star = stars[i];
      var x = w * star.x, y = h * star.y;
      var dist = Math.hypot(x - cursor.x, y - cursor.y);
      var bright = (cursor.active && dist < 116) || (pulse && dist < 155);
      star.light += ((bright ? 1 : 0) - star.light) * 0.15;
      var near = still ? 0 : star.light;
      x += (cursor.x - x) * near * 0.16 * star.depth;
      y += (cursor.y - y) * near * 0.16 * star.depth;
      var quiet = x > text.left - 8 && x < text.right + 8 && y > top && y < text.bottom;
      var twinkle = 0.5 + 0.5 * Math.sin((still ? 0 : now) * (0.65 + star.depth) + star.phase);
      var opacity = (0.11 + twinkle * 0.4 * star.depth + near * 0.4) * (quiet ? 0.16 : 1);
      var accent = still && !quiet && star.depth > 0.90 && twinkle > 0.68;
      point(x, y, accent ? 1.65 : 0.45 + star.depth * 0.58 + near * 0.5, opacity);
      if (!quiet && near > 0.12 && dist < 160 && close.length < 6) close.push({ x: x, y: y, light: near });
    }
    if (close.length > 1) {
      close.sort(function (a, b) { return a.x - b.x; });
      connect(close, close[0].light * 0.7);
    }
    if ((pulse && close.length < 3) || (still && now - skyAt < 1.6)) {
      var spread = still ? 1 : Math.min(1, (now - skyAt) * 3);
      var points = [[-66, 10], [-36, -21], [0, 0], [24, -31], [52, -17]];
      connect(points.map(function (p) {
        return { x: cursor.x + p[0] * spread, y: cursor.y + p[1] * spread };
      }), still ? 1 : Math.sin(Math.max(0, now - skyAt) * Math.PI / 1.6));
    }
    if (age < 1.9 && view === 'home') {
      var r = portrait.getBoundingClientRect();
      var path = [[0.1,0.53],[0.29,0.26],[0.55,0.12],[0.78,0.32],[0.71,0.52],[0.46,0.46],[0.29,0.26]];
      var alpha = still ? 1 : Math.max(0, Math.min(1, (age - 0.12) * 3, (1.65 - age) * 3));
      connect(path.map(function (p) { return { x: r.left + r.width * p[0], y: r.top + r.height * p[1] }; }), alpha);
    }
    if (wish < 2 && view === 'home') {
      var box = moon.getBoundingClientRect();
      point(box.left + box.width / 2, box.top + box.height / 2, 5, still ? 1 : Math.sin(wish * 1.57) ** 2);
    }
    if (!still && now >= nextMeteor && w > 960) {
      var dir = view === 'projects' ? 1 : -1;
      meteor(now, w * (0.5 - dir * 0.12), h * (0.04 + 0.1 * Math.random()), dir * w * 0.38, h * 0.16);
      nextMeteor = now + 9 + Math.random() * 13;
    }
    meteors = meteors.filter(function (m) { return trail(m, now); });
  }

  function wakeSky() {
    if (pen && !skyFrame) skyFrame = requestAnimationFrame(drawSky);
  }

  // A still constellation needs just two frames, one to show it and one to clear it.
  function revealSky(duration) {
    wakeSky();
    if (reduced.matches) setTimeout(wakeSky, duration);
  }

  portrait.addEventListener('click', function () {
    portraitAt = performance.now() / 1000;
    chime('portrait');
    revealSky(1900);
  });
  moon.addEventListener('click', function () {
    var now = performance.now() / 1000;
    if (now - wishAt < 2) return;
    wishAt = now;
    chime('moon');
    if (!reduced.matches) {
      for (var i = 0; i < 10; i++) {
        meteor(now + i * 0.19, innerWidth * (0.2 + Math.random()), innerHeight * Math.random() * 0.38,
          -innerWidth * (0.25 + Math.random() * 0.38), innerHeight * (0.13 + Math.random() * 0.22));
      }
    }
    revealSky(2000);
  });
  window.addEventListener('click', function (e) {
    if (e.target.closest(foreground) || !getSelection().isCollapsed) return;
    cursor.x = e.clientX;
    cursor.y = e.clientY;
    skyAt = performance.now() / 1000;
    chime('sky');
    revealSky(1600);
  });
  window.addEventListener('resize', wakeSky);
  window.addEventListener('scroll', function () { if (reduced.matches) wakeSky(); }, { passive: true });
  reduced.addEventListener('change', function () {
    if (reduced.matches) {
      root.classList.add('settled');
      if (swap) showView();
    }
    meteors = [];
    portraitAt = wishAt = skyAt = -10;
    stars.forEach(function (star) { star.light = 0; });
    wakeSky();
  });
  wakeSky();

  window.addEventListener('resize', function () {
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    measure();
    wake();
  });
  var gl = canvas && layers.length && canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) {
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    return;
  }

  var TILE = 4;
  var END = 1.8;
  var MORPH = 2.2;
  var BASE = [0.110, 0.114, 0.125];

  // Shared by both shaders: reading the picture, and the disc inside it that turns.
  var ART = [
    'uniform sampler2D u_art;',
    'uniform vec4 u_rect;',
    'uniform vec4 u_spin;',
    'uniform vec4 u_spin2;',
    'uniform vec4 u_face;',
    'uniform float u_pulse;',
    'uniform float u_sharp;',

    // Maps a point of the picture into the disc (length 1 at its rim) and back.
    'vec2 toDisc(vec2 uv) {',
    '  vec2 d = (uv - u_spin.xy) * vec2(u_rect.z / u_rect.w, 1.0);',
    '  float c = cos(u_spin2.x), s = sin(u_spin2.x);',
    '  d = vec2(c * d.x + s * d.y, c * d.y - s * d.x);',
    '  d.y /= u_spin.w;',
    '  return d / u_spin.z;',
    '}',
    'vec2 fromDisc(vec2 e, vec4 disc, float tilt, vec4 rect) {',
    '  e *= disc.z;',
    '  e.y *= disc.w;',
    '  float c = cos(tilt), s = sin(tilt);',
    '  return disc.xy + vec2(c * e.x - s * e.y, s * e.x + c * e.y) / vec2(rect.z / rect.w, 1.0);',
    '}',

    // 1 where the picture is only sparse dust, 0 on its solid parts.
    'float thin(vec2 uv) {',
    '  vec3 a = textureLod(u_art, uv, 3.5).rgb;',
    '  return 1.0 - smoothstep(0.7 * u_spin2.z, 1.3 * u_spin2.z, max(a.r, max(a.g, a.b)));',
    '}',

    // One sample of the picture. Drawn larger than it is, it is taken with steeper blending
    // between its pixels and more contrast against its surroundings, to stay crisp.
    'vec3 pick(vec2 p, float lod) {',
    '  if (lod > 0.0 || u_sharp <= 0.0) return textureLod(u_art, p, lod).rgb;',
    '  vec2 size = vec2(textureSize(u_art, 0));',
    '  vec2 t = p * size - 0.5;',
    '  vec2 f = fract(t);',
    '  f = mix(f, f * f * (3.0 - 2.0 * f), u_sharp);',
    '  vec3 c = textureLod(u_art, (floor(t) + 0.5 + f) / size, 0.0).rgb;',
    '  return max(c + 0.6 * u_sharp * (c - textureLod(u_art, p, 2.0).rgb), 0.0);',
    '}',

    // The picture at a point: inside the disc it turns about the disc centre and breathes
    // with u_pulse.
    'vec3 art(vec2 p, float lod) {',
    '  if (u_face.w >= 0.0) {',
    '    bool left = p.x < 0.6;',
    '    vec2 eye = left ? vec2(0.457, 0.547) : vec2(0.703, 0.532);',
    '    vec2 radius = left ? vec2(0.079, 0.052) : vec2(0.048, 0.049);',
    '    vec2 v = (p - eye) / radius;',
    '    float mask = 1.0 - smoothstep(0.8, 1.18, length(v));',
    '    if (mask > 0.0) {',
    '      float lid = u_face.z * mask;',
    '      float curve = v.y + 0.38 - 0.22 * v.x * v.x;',
    '      vec3 iris = pick(p - u_face.xy * mask, lod);',
    '      vec3 skin = pick(p - vec2(0.0, 0.115), lod);',
    '      float closed = 1.0 - smoothstep(0.07, 0.21, abs(curve));',
    '      return mix(iris, skin * (1.0 - closed), smoothstep(0.0, 0.85, lid));',
    '    }',
    '  }',
    '  vec3 piece = pick(p, lod);',
    '  if (u_spin.z <= 0.0) return piece;',
    '  vec2 e = toDisc(p);',
    '  float r = length(e);',
    '  if (r >= 1.0) return piece;',
    '  float c = cos(u_spin2.y), s = sin(u_spin2.y);',
    '  vec2 q = fromDisc(vec2(c * e.x + s * e.y, c * e.y - s * e.x), u_spin, u_spin2.x, u_rect);',
    '  float w = smoothstep(1.0, 0.72, r);',
    '  if (u_spin2.w > 0.0) w *= smoothstep(u_spin2.w, u_spin2.w + 0.15, r);',
    '  if (u_spin2.z > 0.0) w *= thin(p) * thin(q);',
    '  return mix(piece, pick(q, lod), w) * mix(1.0, u_pulse, smoothstep(0.95, 0.4, r));',
    '}'
  ].join('\n');

  var VERT = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec2 u_grid;',
    'uniform vec2 u_res;',
    'uniform float u_dpr;',
    'uniform float u_t;',
    'uniform float u_time;',
    'uniform float u_seed;',
    'uniform vec3 u_ptr;',
    'uniform vec4 u_idle;',
    'uniform vec3 u_wave;',
    'uniform sampler2D u_other;',
    'uniform vec4 u_orect;',
    'uniform vec4 u_ospin;',
    'uniform float u_otilt;',
    'uniform vec2 u_morph;',
    'uniform float u_near;',
    'uniform vec2 u_origin;',
    'uniform vec4 u_late;',
    'uniform float u_stars;',
    ART,
    'flat out vec2 v_uv;',
    'flat out vec2 v_center;',
    'flat out vec3 v_dot;',
    'flat out float v_form;',
    'flat out float v_star;',

    'vec4 hash4(vec2 p) {',
    '  vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));',
    '  q += dot(q, q.wzxy + 33.33);',
    '  return fract((q.xxyz + q.yzzw) * q.zywx);',
    '}',

    'void main() {',
    '  int across = int(u_grid.x);',
    '  vec2 cell = vec2(gl_VertexID % across, gl_VertexID / across);',
    '  vec2 uv = (cell + 0.5) / u_grid;',
    '  vec2 tex = vec2(textureSize(u_art, 0));',
    '  vec3 avg = art(uv, log2(max(tex.x / u_grid.x, tex.y / u_grid.y)));',
    '  float lum = max(avg.r, max(avg.g, avg.b));',
    '  float rim = u_spin.z > 0.0 ? length(toDisc(uv)) : 9.0;',

    // Empty sky: a few of its tiles (u_stars is the share) hold a star, fewer toward the top
    // and the sides of the picture. The rest are skipped.
    '  vec4 sky = vec4(0.0);',
    '  if (lum < 0.012 && rim > 1.05) {',
    '    sky = hash4(cell * 1.31 + 19.0);',
    '    float room = u_stars * smoothstep(0.88, 0.45, uv.y) * smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x);',
    '    vec3 near = textureLod(u_art, uv, 5.0).rgb;',
    '    if (sky.x >= room || max(near.r, max(near.g, near.b)) > 0.03) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
    '    sky.x = 1.0;',
    '    avg = mix(vec3(0.72, 0.80, 0.95), vec3(1.0, 0.94, 0.86), step(0.45, sky.y)) * mix(0.3, 1.0, sky.z * sky.z);',
    '    lum = max(avg.r, max(avg.g, avg.b));',
    '  }',
    '  lum = max(lum, 0.012);',

    '  vec4 h = hash4(cell + u_seed);',
    '  vec4 k = hash4(cell.yx + u_seed + 71.0);',

    // Small rotations about the neck, wrist and knuckles. Keep the cut edges anchored.
    '  vec2 home = u_rect.xy + uv * u_rect.zw;',
    '  if (u_idle.x != 0.0) {',
    '    vec2 arm = (uv - vec2(0.81, 0.31)) * u_rect.zw;',
    '    float neck = smoothstep(0.04, 0.30, uv.y + 0.52 * (0.8 - uv.x));',
    '    home += vec2(-arm.y * (1.0 - smoothstep(0.83, 1.0, uv.x)), arm.x) * u_idle.x * neck;',
    '  } else if (u_idle.w != 0.0 || u_idle.y != 0.0) {',
    '    vec2 wrist = (uv - vec2(0.32, 0.26)) * u_rect.zw;',
    '    vec2 lift = vec2(-wrist.y, wrist.x) * u_idle.y * smoothstep(0.10, 0.36, uv.x);',
    '    bool thumb = uv.x < 0.54;',
    '    vec2 joint = thumb ? vec2(0.37, 0.47) : vec2(0.70, 0.39);',
    '    vec2 tip = (uv - joint) * u_rect.zw;',
    '    float curl = smoothstep(joint.y, joint.y + 0.13, uv.y) * (thumb ? -0.75 : 1.0);',
    '    curl *= smoothstep(0.0, 0.065, abs(uv.x - 0.54)) * (1.0 - smoothstep(0.62, 0.70, uv.y));',
    // The planet shares the wrist's arc. Only the fingers curl around it.
    '    vec2 ring = (uv - u_spin.xy) * vec2(u_rect.z / u_rect.w, 1.0);',
    '    ring.y -= 0.24 * ring.x;',
    '    float planet = 1.0 - smoothstep(1.0, 1.42, length(ring / vec2(0.092, 0.054)));',
    '    lift += vec2(-tip.y, tip.x) * curl * u_idle.z * (1.0 - planet);',
    '    lift.y += u_idle.w * u_rect.w * planet;',
    '    home += lift;',
    '  }',

    // Light spreads from the shore. The ridges rise above it and the reflection follows below.
    '  vec2 pos = home;',
    '  float pop = 1.0, lit = 1.0;',
    '  float lifted = max(u_face.w, 0.0);',
    '  if (u_t < 1.8 || lifted > 0.0) {',
    '    if (u_stars > 0.0) {',
    '      vec2 delta = uv - u_origin;',
    '      float shore = min(1.0, 2.0 * abs(delta.x));',
    '      float water = step(delta.y, 0.0);',
    '      float level = min(1.0, 3.4 * abs(delta.y));',
    '      float start = 0.07 + 0.64 * shore + 0.26 * level + 0.09 * h.z + 0.13 * water;',
    '      float moon = u_late.z > 0.0 ? 1.0 - smoothstep(0.52, 0.9, length((uv - u_late.xy) * u_rect.zw) / (u_late.z * u_rect.w)) : 0.0;',
    '      float t = u_t - mix(start, 0.94, moon);',
    '      lit = smoothstep(0.0, 0.14, t);',
    '      pop = smoothstep(0.42, 0.61, t);',
    '      float rise = smoothstep(0.0, 0.51, t);',
    '      float curl = sin(3.14159 * rise);',
    '      float ripple = sin(120.0 * delta.y - 6.28 * rise + 5.0 * delta.x);',
    '      pos.y -= mix(delta.y, u_late.w, moon) * u_rect.w * (1.0 - rise);',
    '      pos.x += u_rect.w * curl * mix(0.036 * (h.x - 0.5) - 0.09 * delta.x, 0.045 * ripple, water);',
    '      pos += (k.xy - 0.5) * (1.0 - pop) * u_rect.zw / u_grid;',
    '      avg = mix(avg, lum * vec3(1.0, 0.78, 0.41), (1.0 - rise) * 0.92);',
    '    } else {',
    '      vec2 center = u_rect.xy + u_origin * u_rect.zw;',
    '      float r = length(home - center) / u_rect.w;',
    '      float delay = 0.18 * h.z + min(0.55, 0.72 * r);',
    '      float t = clamp((u_t - delay) / 0.82, 0.0, 1.0);',
    '      lit = smoothstep(0.0, 0.24, u_t - 0.26 * k.w);',
    '      pop = smoothstep(0.82, 1.0, t);',
    '      float drift = max(1.0 - smoothstep(0.0, 1.0, t), lifted);',
    '      float radius = 0.012 + pow(h.y, 1.65) * (u_face.w >= 0.0 ? 0.65 : 0.78);',
    '      float angle = 2.0944 * floor(3.0 * k.z) + 6.5 * radius - 3.2 * drift + 0.44 * (h.w - 0.5) + 1.7 * u_t;',
    '      vec2 arm = vec2(cos(angle), sin(angle));',
    '      arm = vec2(arm.x - 0.45 * arm.y, 0.45 * arm.x + 0.58 * arm.y);',
    '      pos = mix(home, center + arm * radius * u_rect.w, drift);',
    '    }',
    '  }',

    // When one picture gives way to another (u_morph.x runs 0..1; u_morph.y is 0 for the one
    // leaving, 1 for the one arriving), each tile travels in an arc between its own place and a
    // lit spot of the other picture, taking that spot's colour on the way. Everything goes in one
    // sweep, the side facing the journey first; what is inside the disc lands in the other disc.
    // Two pictures in the same place (u_near > 0) trade tiles with spots close by instead.
    '  float away = 0.0, flight = 0.0, carried = 0.0, vis = 1.0;',
    '  vec3 other = vec3(0.0);',
    '  if (u_morph.x >= 0.0) {',
    '    vec2 heading = (u_orect.xy + 0.5 * u_orect.zw - u_rect.xy - 0.5 * u_rect.zw) * (1.0 - 2.0 * u_morph.y);',
    '    if (u_near > 0.0) heading = vec2(1.0, 0.0);',
    '    float front = dot((uv - 0.5) * u_rect.zw, normalize(heading)) / (0.5 * length(u_rect.zw));',
    '    float turnAt = mix(h.z, 0.5 - 0.5 * front, 0.6);',
    '    float along = clamp((u_morph.x - 0.3 * turnAt) / 0.7, 0.0, 1.0);',
    '    away = mix(along, 1.0 - along, u_morph.y);',
    '    vec2 spot = vec2(0.5);',
    '    if ((rim < 1.0 || u_face.w >= 0.0) && u_ospin.z > 0.0) {',
    '      vec2 disc = u_face.w >= 0.0 ? (uv - 0.5) * 1.6 : toDisc(uv) * 0.9;',
    '      spot = fromDisc(disc, u_ospin, u_otilt, u_orect);',
    '      other = textureLod(u_other, spot, 3.0).rgb;',
    '    } else {',
    '      float best = -1.0;',
    '      for (int i = 1; i <= 3; i++) {',
    '        vec4 c = hash4(cell + u_seed + 17.0 * float(i));',
    '        for (int j = 0; j < 2; j++) {',
    '          vec2 cuv = j == 0 ? c.xy : c.zw;',
    '          if (u_near > 0.0) cuv = clamp((home - u_orect.xy) / u_orect.zw + (cuv - 0.5) * u_near * vec2(1.0, 2.0), 0.0, 1.0);',
    '          vec3 ca = textureLod(u_other, cuv, 3.0).rgb;',
    '          float cl = max(ca.r, max(ca.g, ca.b));',
    '          if (best < 0.08 && cl > best) { best = cl; spot = cuv; other = ca; }',
    '        }',
    '      }',
    '    }',
    '    float ol = max(max(other.r, max(other.g, other.b)), 0.012);',
    '    other = other / ol * min(1.0, ol * 1.5);',
    '    vec2 there = u_orect.xy + spot * u_orect.zw;',
    '    float e = clamp((away - 0.12) / 0.88, 0.0, 1.0);',
    '    e = e * e * e * (e * (6.0 * e - 15.0) + 10.0);',
    '    float span = length(there - pos);',
    '    flight = sin(3.14159 * e);',
    '    pos = mix(pos, there, e);',
    '    pos.y += flight * (0.12 + 0.07 * h.w) * span;',
    '    pos += flight * 0.02 * span * vec2(sin(6.283 * (1.5 * e + h.x) + u_time), cos(6.283 * (1.2 * e + h.y) + 0.8 * u_time));',
    '    carried = smoothstep(0.25, 0.75, e);',
    '    vis = 1.0 - smoothstep(0.8, 1.0, e);',
    '  }',

    // A passing cursor curls the loose dots. A tap sends out a wave with a smaller return stroke.
    '  vec2 push = vec2(0.0);',
    '  if (u_face.w < 0.0) {',
    '    vec2 d = (pos - u_ptr.xy) / u_dpr;',
    '    float dl = max(length(d), 0.001);',
    '    float near = max(0.0, 1.0 - dl / 125.0);',
    '    vec2 swirl = vec2(-d.y, d.x) * (0.75 + 0.25 * sin(u_time * 2.0 + h.y));',
    '    push = (d + swirl) / dl * u_ptr.z * near * near * 36.0 * (0.45 + k.x);',
    '    if (u_wave.z < 1.8) {',
    '      vec2 w = (pos - u_wave.xy) / u_dpr;',
    '      float wl = max(length(w), 0.001);',
    '      float ring = (wl - u_wave.z * 710.0) / 52.0;',
    '      push += w / wl * cos(ring * 2.2) * exp(-ring * ring * 0.55 - u_wave.z * 2.1) * 36.0 * (0.4 + k.y);',
    '    }',
    '    push *= u_dpr;',
    '    pos += push;',
    '  }',

    // Tiles in the air or pushed aside are round dots of their colour.
    '  float loose = max(smoothstep(0.4, 2.0, length(push) / u_dpr), lifted);',
    '  float form = smoothstep(0.35, 1.0, pop) * (1.0 - loose) * (1.0 - smoothstep(0.0, 0.12, away));',
    '  vec2 tile = u_rect.zw / u_grid;',
    '  float full = max(tile.x, tile.y) + 1.5;',
    '  float star = u_dpr * mix(1.5, 3.6, pow(k.z, 5.0));',
    '  float size = mix(star * (1.0 + 0.4 * loose), full * 0.85, pop * (1.0 - loose)) * mix(0.3, 1.0, lit);',
    '  size = mix(size, star * 1.3, flight);',
    // A star is a small dot; one in nine is larger and throws four rays.
    '  float rays = step(0.89, sky.w);',
    '  if (sky.x > 0.0) {',
    '    form = 0.0;',
    '    size = u_dpr * mix(mix(1.5, 2.8, sky.z), mix(9.0, 15.0, sky.z), rays) * mix(0.3, 1.0, lit);',
    '  }',
    '  v_star = sky.x * rays * size;',
    '  gl_PointSize = mix(size, full, form);',
    '  gl_Position = vec4(pos / u_res * 2.0 - 1.0, 0.0, 1.0);',

    '  float blink = 0.8 + 0.2 * sin(u_time * (1.0 + 2.0 * k.x) + 50.0 * h.x);',
    '  if (sky.x > 0.0) blink = 0.3 + 0.9 * pow(0.5 + 0.5 * sin(u_time * (0.5 + 1.6 * k.x) + 50.0 * h.x), 3.0);',
    '  float flash = 1.0 + 1.25 * (1.0 - pop) + 0.65 * loose;',
    '  v_dot = mix(avg / lum * min(1.0, lum * 1.5), other, carried) * (1.0 + 0.6 * flight) * vis * blink * lit * flash;',
    '  v_uv = uv;',
    '  v_center = pos;',
    '  v_form = form;',
    '}'
  ].join('\n');

  var FRAG = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec3 u_base;',
    'uniform float u_gain;',
    'uniform float u_lod;',
    'uniform float u_time;',
    'uniform int u_scene;',
    ART,
    'flat in vec2 v_uv;',
    'flat in vec2 v_center;',
    'flat in vec3 v_dot;',
    'flat in float v_form;',
    'flat in float v_star;',
    'out vec4 color;',

    'float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float drift(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y);',
    '}',

    // Work in the landscape drawings' 1600 by 538 coordinates so light follows each tile.
    'vec3 landscape(vec3 ink, vec2 xy) {',
    '  if (u_scene == 2) {',
    '    vec2 d = xy - vec2(832.0, 374.0);',
    '    if (abs(d.x) > 130.0 || abs(d.y) > 48.0) return ink;',
    // A slow beacon, with a narrower flare and a pool of light across the ground.
    '    float breath = 0.5 + 0.5 * sin(1.38 * u_time + 0.45);',
    '    float r = length(d);',
    '    float halo = exp(-r / (4.0 + 8.0 * breath));',
    '    float ray = exp(-abs(d.y) * 0.84 - abs(d.x) * 0.046);',
    '    vec2 floorLight = (d - vec2(0.0, 22.0)) / vec2(64.0, 9.0);',
    '    float spill = exp(-dot(floorLight, floorLight)) * ink.r;',
    '    ink *= 1.0 - 0.52 * (1.0 - breath) * (1.0 - smoothstep(2.0, 19.0, r));',
    '    return ink + vec3(1.0, 0.71, 0.31) * breath * (1.25 * halo + 0.55 * ray + 0.42 * spill);',
    '  }',
    '  if (xy.y < 352.0 || xy.y > 442.0 || abs(xy.x - 820.0) > 244.0) return ink;',
    // Separate rhythms for warm windows and occasional glints along the skyline.
    '  vec2 pane = xy / vec2(3.6, 2.8);',
    '  float seed = grain(floor(pane));',
    '  float spot = 1.0 - smoothstep(0.05, 0.56, length(fract(pane) - 0.5));',
    '  float warm = smoothstep(0.08, 0.4, ink.r - ink.b);',
    '  float window = 0.5 + 0.5 * sin(6.28 * seed + u_time * (1.2 + 1.9 * seed));',
    '  ink *= 1.0 + warm * (0.76 * spot * window * window - 0.09);',
    '  float block = floor(xy.x / 24.0);',
    '  float phase = grain(vec2(block, 5.0));',
    '  float glow = pow(0.5 + 0.5 * cos(phase * 6.28 + u_time * (1.25 + phase)), 8.0);',
    '  float roof = exp(-pow(abs(block - 33.5) / 5.0, 2.0));',
    '  vec2 lamp = vec2(24.0 * block + 8.0 + 8.0 * phase, 409.0 - roof * (8.0 + 28.0 * grain(vec2(block, 2.0))));',
    '  vec2 d = abs(xy - lamp);',
    '  float glint = exp(-length(d) * 0.47) + 0.6 * exp(-min(d.x, d.y) * 1.8 - max(d.x, d.y) * 0.25);',
    '  float reflection = exp(-0.22 * d.x - abs(xy.y - 420.0) * 0.16) * ink.b;',
    '  return ink + glow * (glint + reflection) * vec3(1.0, 0.91, 0.72);',
    '}',

    'void main() {',
    '  vec2 off = (gl_FragCoord.xy - v_center) / u_rect.zw;',
    '  vec2 p = v_uv + off;',
    '  vec3 piece = art(p, u_lod);',

    // Lone specks in the dark are stars: each brightens and dims at its own pace.
    '  vec3 sky = textureLod(u_art, p, 5.0).rgb;',
    '  float lone = 1.0 - smoothstep(0.025, 0.09, max(sky.r, max(sky.g, sky.b)));',
    '  vec2 q = p * vec2(textureSize(u_art, 0));',
    '  float beat = 0.5 + 0.5 * sin(u_time * (0.7 + 1.5 * drift(q / 90.0 + 7.0)) + 30.0 * drift(q / 60.0));',
    '  piece *= mix(1.0, 0.5 + 1.3 * beat * beat, lone);',
    '  if (u_scene != 0) piece = landscape(piece, vec2(p.x, 1.0 - p.y) * vec2(1600.0, 538.0));',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float shape = smoothstep(0.5, 0.12, length(c));',
    '  if (v_star > 0.0) {',
    '    vec2 a = abs(c);',
    '    float ray = exp(-min(a.x, a.y) * v_star * 1.7) * pow(max(0.0, 1.0 - 2.0 * max(a.x, a.y)), 2.0);',
    '    shape = max(smoothstep(0.13, 0.02, length(c)), 0.85 * ray);',
    '  }',
    '  vec3 speck = v_dot * shape;',
    '  color = vec4(u_base + mix(speck, piece, v_form) * u_gain, 1.0);',
    '}'
  ].join('\n');

  var NAMES = ['u_art', 'u_other', 'u_orect', 'u_ospin', 'u_otilt', 'u_morph', 'u_near', 'u_origin', 'u_late', 'u_stars',
    'u_rect', 'u_grid', 'u_res', 'u_dpr', 'u_t', 'u_time', 'u_face', 'u_seed', 'u_ptr', 'u_wave',
    'u_spin', 'u_spin2', 'u_base', 'u_gain', 'u_lod', 'u_pulse', 'u_sharp', 'u_idle', 'u_scene'];

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('dots: ' + gl.getShaderInfoLog(s));
    return s;
  }

  var prog, loc = {};

  function build() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      prog = null;
      return false;
    }
    gl.useProgram(prog);
    NAMES.forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    gl.uniform3fv(loc.u_base, BASE);
    gl.uniform1i(loc.u_art, 0);
    gl.uniform1i(loc.u_other, 1);
    gl.clearColor(BASE[0], BASE[1], BASE[2], 1);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.bindVertexArray(gl.createVertexArray());
    return true;
  }

  function upload(layer) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer.img);
    } catch (e) {
      return false;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    layer.tex = tex;
    return true;
  }

  var dpr = 1, width = 0, height = 0;
  var clock = 0, last = 0, raf = 0, live = false;
  var ptr = { x: 0, y: 0, tx: 0, ty: 0, on: 0, want: 0 };
  var ripple = { x: 0, y: 0, at: -100 };

  measure = function () {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    width = Math.round(window.innerWidth * dpr);
    height = Math.round(window.innerHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    layers.forEach(function (layer) {
      var r = layer.img.getBoundingClientRect();
      if (layer.inflow && !r.width && layer.t > 0 && !shown(layer)) return;
      layer.rect[0] = r.left * dpr;
      layer.rect[1] = (window.innerHeight - r.bottom) * dpr;
      layer.rect[2] = r.width * dpr;
      layer.rect[3] = r.height * dpr;
      layer.cols = Math.max(1, Math.ceil(r.width / TILE));
      layer.rows = Math.max(1, Math.ceil(r.height / TILE));
      layer.gain = parseFloat(getComputedStyle(layer.img).getPropertyValue('--gain')) || 1;
      var scale = Math.max(1, layer.rect[2]) / (layer.img.naturalWidth || 1);
      layer.lod = Math.max(0, -Math.log2(scale));
      layer.sharp = Math.min(1, Math.max(0, scale - 1));
    });
  };

  // Pictures turning into one another, pair by pair: in each, `from` leaves and `to` arrives,
  // and `p` runs 0..1 for all of them together.
  var morph = { pairs: [], p: 0, goal: 1 };
  var profile = layers.find(function (l) { return l.name === 'me'; });
  var hand = layers.find(function (l) { return l.name === 'hand'; });

  function mateOf(layer) {
    for (var i = 0; i < morph.pairs.length; i++) {
      if (morph.pairs[i].from === layer) return morph.pairs[i].to;
      if (morph.pairs[i].to === layer) return morph.pairs[i].from;
    }
    return null;
  }
  function arriving(layer) {
    return morph.pairs.some(function (duo) { return duo.to === layer; });
  }

  pair = function (outs, inns) {
    if (morph.pairs.length) {
      // Turning back halfway just runs the same journey the other way.
      morph.goal = outs.indexOf(morph.pairs[0].from) >= 0 ? 1 : 0;
      return;
    }
    if (reduced.matches) return;
    outs.forEach(function (out, i) {
      var inn = inns[i];
      if (!inn || !out.tex || !inn.tex) return;
      morph.pairs.push({ from: out, to: inn });
      inn.t = END;
    });
    // The hand still pairs with the head. Its planet also collects the portrait's dots.
    if (profile.tex && hand.rect[2] && mateOf(hand)) {
      if (arriving(hand)) morph.pairs.push({ from: profile, to: hand });
      else {
        morph.pairs.push({ from: hand, to: profile });
        profile.t = END;
      }
    }
    morph.p = 0;
    morph.goal = 1;
  };

  function toward(value, goal, step) {
    return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
  }

  // Moves every layer along its timeline: forward while its view is shown, back when it is not.
  function advance(dt) {
    var still = reduced.matches;
    if (morph.pairs.length) {
      morph.p = still ? morph.goal : toward(morph.p, morph.goal, dt / MORPH);
      if (morph.p === morph.goal) {
        morph.pairs.forEach(function (duo) { (morph.goal ? duo.from : duo.to).t = 0; });
        morph.pairs = [];
      }
    }
    layers.forEach(function (layer) {
      if (mateOf(layer)) {
        layer.t = toward(layer.t, END, dt * 1.55);
        return;
      }
      var on = layer.tex && shown(layer);
      if (still) {
        layer.t = on ? END : 0;
        return;
      }
      var speed = on ? (layer.slow ? 1 : 1.55) : 2.8;
      if (layer.inflow) speed = on ? 1.6 : 4;
      layer.t = toward(layer.t, on ? END : 0, dt * speed);
      if (layer.t >= END) layer.slow = false;
    });
  }

  function pose(layer, mate) {
    if (reduced.matches || !layer.spin) return gl.uniform4f(loc.u_idle, 0, 0, 0, 0);
    var away = mate ? (arriving(layer) ? 1 - morph.p : morph.p) : 0;
    var f = Math.max(0, Math.min(1, (layer.t - 1.18) / (END - 1.18), 1 - away * 4));
    var weight = f * f * (3 - 2 * f);
    if (layer === hand) {
      var lift = Math.sin(0.93 * clock);
      var curl = Math.sin(0.93 * clock - 0.8) + 0.32 * Math.sin(1.61 * clock);
      var hover = 0.005 * Math.sin(1.29 * clock - 0.5);
      gl.uniform4f(loc.u_idle, 0, weight * 0.017 * lift, weight * 0.046 * curl, weight * hover);
    } else {
      var nod = Math.pow(0.5 - 0.5 * Math.cos(0.51 * clock), 5);
      gl.uniform4f(loc.u_idle, weight * (0.012 * Math.sin(1.06 * clock) + 0.024 * nod - 0.006), 0, 0, 0);
    }
  }

  function draw() {
    var still = reduced.matches;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(loc.u_res, width, height);
    gl.uniform1f(loc.u_dpr, dpr);
    gl.uniform1f(loc.u_time, still ? 0 : clock);
    gl.uniform3f(loc.u_ptr, ptr.x, ptr.y, still ? 0 : ptr.on);
    gl.uniform3f(loc.u_wave, ripple.x, ripple.y, clock - ripple.at);
    layers.forEach(function (layer) {
      if (!layer.tex || !layer.rect[2] || layer.t <= 0) return;
      var spin = layer.spin;
      var mate = mateOf(layer);
      if (layer.inflow && mate && !mate.rect[2]) {
        if (!shown(layer)) return;
        mate = null;
      }
      if (layer.inflow && !mate && shown(layer) && root.dataset.view !== view) return;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, (mate || layer).tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, layer.tex);
      if (mate) {
        var ms = mate.spin;
        gl.uniform2f(loc.u_morph, morph.p, arriving(layer) ? 1 : 0);
        gl.uniform1f(loc.u_near, Math.abs(mate.rect[0] + mate.rect[2] / 2 - layer.rect[0] - layer.rect[2] / 2) < 0.25 * layer.rect[2] ? 0.22 : 0);
        gl.uniform4fv(loc.u_orect, mate.rect);
        gl.uniform4f(loc.u_ospin, ms ? ms[0] : 0, ms ? 1 - ms[1] : 0, ms ? ms[2] : 0, ms ? ms[3] : 1);
        gl.uniform1f(loc.u_otilt, ms ? ms[4] * Math.PI / 180 : 0);
      } else {
        gl.uniform2f(loc.u_morph, -1, 0);
      }
      gl.uniform4fv(loc.u_rect, layer.rect);
      gl.uniform2f(loc.u_grid, layer.cols, layer.rows);
      gl.uniform1f(loc.u_t, layer.t);
      pose(layer, mate);
      if (layer.name === 'me' && !still) {
        var age = performance.now() / 1000 - portraitAt;
        var scatter = Math.max(0, Math.min(1, age / 0.48, (1.9 - age) / 0.72));
        var blink = Math.max(0, 1 - Math.abs(clock % 5.7 - 2.2) / 0.13, 1 - Math.abs(age - 2.05) / 0.14);
        var x = (ptr.x - layer.rect[0] - layer.rect[2] / 2) / (240 * dpr);
        var y = (ptr.y - layer.rect[1] - layer.rect[3] / 2) / (240 * dpr);
        gl.uniform4f(loc.u_face, 0.014 * Math.tanh(x) * ptr.on, 0.009 * Math.tanh(y) * ptr.on,
          blink, scatter * scatter * (3 - 2 * scatter));
      } else {
        gl.uniform4f(loc.u_face, 0, 0, 0, layer.name === 'me' ? 0 : -1);
      }
      gl.uniform1f(loc.u_seed, layer.seed);
      var fading = layer.inflow && !mate && !shown(layer);
      gl.uniform1f(loc.u_gain, fading ? Math.min(1, layer.t / 1.5) : layer.gain);
      gl.uniform1f(loc.u_lod, layer.lod);
      gl.uniform1f(loc.u_sharp, layer.sharp);
      gl.uniform2f(loc.u_origin, layer.origin[0], 1 - layer.origin[1]);
      gl.uniform1f(loc.u_stars, layer.stars);
      gl.uniform1i(loc.u_scene, layer.name === 'city' ? 1 : layer.name === 'rover' ? 2 : 0);
      var late = layer.late;
      gl.uniform4f(loc.u_late, late ? late[0] : 0, late ? 1 - late[1] : 0, late ? late[2] : 0, late ? late[3] : 0);
      if (spin) {
        gl.uniform4f(loc.u_spin, spin[0], 1 - spin[1], spin[2], spin[3]);
        var unwind = 1.4 * Math.pow(1 - layer.t / END, 3);
        var angle = still ? 0 : (clock * spin[5] % 1) * 2 * Math.PI + unwind;
        gl.uniform4f(loc.u_spin2, spin[4] * Math.PI / 180, angle, spin[6] || 0, spin[7] || 0);
        gl.uniform1f(loc.u_pulse, still ? 1 : 1 - (spin[8] || 0) * (0.5 + 0.5 * Math.sin(clock * 1.1)));
      } else {
        gl.uniform4f(loc.u_spin, 0, 0, 0, 1);
        gl.uniform1f(loc.u_pulse, 1);
      }
      gl.drawArrays(gl.POINTS, 0, layer.cols * layer.rows);
    });
  }

  function frame(now) {
    raf = 0;
    if (!prog) return;
    var still = reduced.matches;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!still) clock += dt;
    var k = 1 - Math.exp(-9 * dt);
    ptr.x += (ptr.tx - ptr.x) * k;
    ptr.y += (ptr.ty - ptr.y) * k;
    ptr.on += (ptr.want - ptr.on) * (1 - Math.exp(-5 * dt));
    advance(dt);
    draw();
    if (still) last = 0;
    else raf = requestAnimationFrame(frame);
  }

  wake = function () {
    if (live && !raf && prog) raf = requestAnimationFrame(frame);
  };

  // The first pictures all start together, once they are on the graphics card.
  var waiting = layers.filter(shown).filter(enabled);

  arrived = function (layer) {
    if (!prog || !upload(layer)) return;
    measure();
    if (live) return wake();
    waiting = waiting.filter(function (item) { return item !== layer; });
    if (waiting.length) return;
    live = true;
    canvas.classList.add('is-live');
    if (reduced.matches) advance(0);
    draw();
    if (!reduced.matches) wake();
    var rest = function () { layers.forEach(function (l) { fetchArt(l, arrived); }); };
    if (window.requestIdleCallback) requestIdleCallback(rest, { timeout: 800 });
    else setTimeout(rest, 400);
  };

  function aim(e) {
    if (reduced.matches) return;
    var x = e.clientX * dpr;
    var y = (window.innerHeight - e.clientY) * dpr;
    if (e.type === 'pointerdown' && !e.target.closest('a, button')) {
      ripple.x = x;
      ripple.y = y;
      ripple.at = clock;
    }
    if (e.pointerType === 'mouse') {
      cursor.x = e.clientX;
      cursor.y = e.clientY;
      cursor.active = !e.target.closest(foreground);
      ptr.tx = x;
      ptr.ty = y;
      if (!ptr.want) { ptr.x = x; ptr.y = y; }
      ptr.want = 1;
    } else {
      ptr.want = 0;
    }
    wake();
  }

  function release() {
    cursor.active = false;
    ptr.want = 0;
    wake();
  }

  if (!build()) {
    layers.forEach(function (layer) { fetchArt(layer, function () {}); });
    return;
  }
  // The canvas draws the pictures from here on, so their still copies never show.
  root.classList.add('art-live');
  measure();
  layers.forEach(function (layer) { if (shown(layer)) fetchArt(layer, arrived); });

  var passive = { passive: true };
  var layout = new ResizeObserver(function () { measure(); more(); wake(); });
  document.querySelectorAll('.content').forEach(function (section) { layout.observe(section); });
  window.addEventListener('scroll', function () { measure(); wake(); }, passive);
  window.addEventListener('pointermove', aim, passive);
  window.addEventListener('pointerdown', aim, passive);
  window.addEventListener('pointerup', release, passive);
  window.addEventListener('pointercancel', release, passive);
  window.addEventListener('blur', release);
  root.addEventListener('pointerleave', release, passive);
  reduced.addEventListener('change', function () {
    // Resuming motion should never replay the shoreline intro.
    clock = Math.max(clock, 2.1);
    ripple.at = -100;
    ptr.on = 0;
    release();
  });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); prog = null; });
  canvas.addEventListener('webglcontextrestored', function () {
    if (!build()) return;
    layers.forEach(function (layer) { if (layer.tex) upload(layer); });
    last = 0;
    wake();
  });
})();
