// Switches between the views of the page and draws their illustrations as thousands of small
// tiles: lit up in place by a ring that spreads through each picture, flown from one picture
// to the next when the view changes, and loose around the pointer.
(function () {
  var root = document.documentElement;
  var canvas = document.getElementById('cosmos');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var store = window.ART = window.ART || {};

  function current() {
    return location.hash === '#projects' ? 'projects' : 'home';
  }

  function retitle() {
    var section = document.querySelector('.view-' + view);
    if (section && section.dataset.title) document.title = section.dataset.title;
  }

  var view = current();
  root.dataset.view = view;
  retitle();

  var layers = Array.prototype.map.call(document.querySelectorAll('img.art[data-art]'), function (img, n) {
    var spin = (img.dataset.spin || '').split(',').map(Number);
    return {
      img: img,
      name: img.dataset.art,
      views: (img.dataset.view || '').split(' '),
      flipView: img.dataset.flip || '',
      // centre x, centre y from the top, radius, squash, tilt in degrees, turns per second,
      // density limit, inner radius, pulse depth
      spin: spin.length >= 6 ? spin : null,
      // where the picture starts to light up, and the spot that comes last (x, y, radius, rise)
      origin: img.dataset.origin ? img.dataset.origin.split(',').map(Number) : spin.length >= 6 ? spin : [0.5, 0.5],
      late: img.dataset.late ? img.dataset.late.split(',').map(Number) : null,
      stars: +img.dataset.stars || 0,
      // pictures inside the text move with it and take no part in the change between figures
      inflow: !!img.closest('.view'),
      seed: 13.7 * (n + 1),
      tex: null,
      asked: false,
      t: 0,
      slow: true,
      flip: img.dataset.flip === view ? 1 : 0,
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

  // Gives the layer's image its picture, fetching the script that holds it when needed.
  function fetchArt(layer, done) {
    if (layer.asked) return;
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

  function route() {
    var next = current();
    if (next === view) return;
    var figures = layers.filter(function (l) { return !l.inflow; });
    var before = figures.filter(shown);
    view = next;
    var after = figures.filter(shown);
    pair(before.filter(function (l) { return after.indexOf(l) < 0; }),
      after.filter(function (l) { return before.indexOf(l) < 0; }));
    layers.forEach(function (layer) { layer.slow = false; });
    root.classList.add('leaving');
    clearTimeout(swap);
    swap = setTimeout(function () {
      root.dataset.view = view;
      more();
      root.classList.remove('leaving');
      root.style.setProperty('--lead', '0.9s');
      retitle();
      window.scrollTo(0, 0);
      measure();
    }, reduced.matches ? 0 : 240);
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

  // Now and then a shooting star crosses the open part of the sky, away from the figure:
  // a bright head on a slightly falling path, a tapering tail, and dust that glitters out behind.
  var sky = document.createElement('canvas');
  sky.className = 'meteor';
  sky.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(sky, canvas ? canvas.nextSibling : document.body.firstChild);
  var pen = sky.getContext('2d');
  var WARM = [255, 244, 228], PEACH = [237, 184, 148], BLUE = [159, 184, 230];
  function ink(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, a).toFixed(3) + ')'; }
  function blend(a, b, m) { return [0, 1, 2].map(function (i) { return Math.round(a[i] + (b[i] - a[i]) * m); }); }

  function shoot() {
    setTimeout(shoot, 9000 + Math.random() * 13000);
    if (document.hidden || reduced.matches || !pen) return;
    var scale = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
    sky.width = Math.round(w * scale);
    sky.height = Math.round(h * scale);
    var side = view === 'projects' ? 1 : -1;
    var x0 = w * (0.5 - side * (0.02 + 0.16 * Math.random())), y0 = h * (0.04 + 0.26 * Math.random());
    var slope = (13 + 13 * Math.random()) * Math.PI / 180;
    var far = Math.max(w, h) * (0.27 + 0.15 * Math.random());
    var dx = side * far * Math.cos(slope), dy = far * Math.sin(slope), sag = far * 0.07;
    var life = 1150 + 450 * Math.random(), born = performance.now(), dust = [], last = born;

    function at(u) {
      var e = u * (1.5 - 0.5 * u);
      return [x0 + dx * e, y0 + dy * e + sag * e * e];
    }

    function draw(now) {
      var u = Math.min(1, (now - born) / life);
      var glow = Math.min(1, u / 0.1) * Math.min(1, (1 - u) / 0.35);
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.clearRect(0, 0, w, h);
      pen.globalCompositeOperation = 'lighter';
      pen.lineCap = 'round';

      if (u < 1) {
        var steps = 30, span = 0.26 * Math.min(1, u / 0.2);
        for (var i = 0; i < steps; i++) {
          var a = u - span * i / steps, b = u - span * (i + 1) / steps;
          if (b < 0) break;
          var p = at(a), q = at(b), f = 1 - i / steps;
          pen.strokeStyle = ink(f > 0.6 ? blend(PEACH, WARM, (f - 0.6) / 0.4) : blend(BLUE, PEACH, f / 0.6), glow * f * f * 0.9);
          pen.lineWidth = 0.3 + 2.1 * f * f;
          pen.beginPath();
          pen.moveTo(p[0], p[1]);
          pen.lineTo(q[0], q[1]);
          pen.stroke();
        }

        var head = at(u), halo = pen.createRadialGradient(head[0], head[1], 0, head[0], head[1], 16);
        halo.addColorStop(0, ink(WARM, glow));
        halo.addColorStop(0.12, ink(WARM, 0.75 * glow));
        halo.addColorStop(0.3, ink(PEACH, 0.2 * glow));
        halo.addColorStop(1, ink(PEACH, 0));
        pen.fillStyle = halo;
        pen.fillRect(head[0] - 16, head[1] - 16, 32, 32);
        var reach = 11 * glow * (0.8 + 0.2 * Math.sin(now * 0.03));
        [[1, 0], [0, 1]].forEach(function (axis) {
          var ray = pen.createLinearGradient(head[0] - axis[0] * reach, head[1] - axis[1] * reach, head[0] + axis[0] * reach, head[1] + axis[1] * reach);
          ray.addColorStop(0, ink(WARM, 0));
          ray.addColorStop(0.5, ink(WARM, 0.85 * glow));
          ray.addColorStop(1, ink(WARM, 0));
          pen.strokeStyle = ray;
          pen.lineWidth = 0.9;
          pen.beginPath();
          pen.moveTo(head[0] - axis[0] * reach, head[1] - axis[1] * reach);
          pen.lineTo(head[0] + axis[0] * reach, head[1] + axis[1] * reach);
          pen.stroke();
        });

        for (var shed = (now - last) * 0.075 * glow; shed > Math.random(); shed--) {
          var r = Math.random();
          dust.push({
            x: head[0], y: head[1], born: now, life: 500 + 1100 * Math.random(),
            vx: -dx / far * (10 + 30 * Math.random()) + 22 * (Math.random() - 0.5),
            vy: -dy / far * (10 + 30 * Math.random()) + 22 * (Math.random() - 0.5),
            size: 0.5 + 1.1 * r * r, tint: Math.random() < 0.3 ? BLUE : Math.random() < 0.5 ? PEACH : WARM, beat: 6.283 * Math.random()
          });
        }
      }
      last = now;

      dust = dust.filter(function (d) { return now - d.born < d.life; });
      dust.forEach(function (d) {
        var s = (now - d.born) / 1000, t = (now - d.born) / d.life, slow = s / (1 + 1.6 * s);
        pen.fillStyle = ink(d.tint, Math.pow(1 - t, 1.4) * (0.55 + 0.45 * Math.sin(now * 0.018 + d.beat)));
        pen.beginPath();
        pen.arc(d.x + d.vx * slow, d.y + d.vy * slow + 16 * s * s, d.size, 0, 6.283);
        pen.fill();
      });

      if (u < 1 || dust.length) requestAnimationFrame(draw);
      else pen.clearRect(0, 0, w, h);
    }
    requestAnimationFrame(draw);
  }
  setTimeout(shoot, 5000 + Math.random() * 4000);

  var gl = canvas && layers.length && canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) {
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    return;
  }

  var TILE = 4;
  var END = 3.2;
  var MORPH = 2.2;
  var BASE = [0.110, 0.114, 0.125];

  // Shared by both shaders: reading the picture, and the disc inside it that turns.
  var ART = [
    'uniform sampler2D u_art;',
    'uniform vec4 u_rect;',
    'uniform vec4 u_spin;',
    'uniform vec4 u_spin2;',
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
    'uniform float u_flip;',
    'uniform float u_seed;',
    'uniform vec3 u_ptr;',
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
    'flat out float v_side;',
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

    // A mirrored picture turns each tile into a dot, then sends it in an arc to the opposite side.
    '  float turn = clamp(u_flip * 1.7 - 0.7 * mix(k.w, uv.x, 0.5), 0.0, 1.0);',
    '  float f = smoothstep(0.14, 0.86, turn);',
    '  float air = sin(3.14159 * f);',
    '  float lifted = smoothstep(0.0, 0.14, turn) * smoothstep(1.0, 0.86, turn);',
    '  vec2 home = u_rect.xy + uv * u_rect.zw;',
    '  home.x = mix(home.x, 2.0 * u_rect.x + u_rect.z - home.x, f) + air * (h.x - 0.5) * 0.45 * u_res.x;',
    '  home.y += air * (0.03 + 0.2 * h.w * h.w) * u_res.y;',

    // The picture lights up in place: a ring spreads from its origin, each tile flashes as a
    // dot when the ring reaches it, then sharpens. The disc opens first, and one late spot
    // (u_late: centre, radius, how far it rises) comes last, rising into its place.
    '  vec2 shape = vec2(u_rect.z / u_rect.w, 1.0);',
    '  float ringAt = length((uv - u_origin) * shape) / length((step(u_origin, vec2(0.5)) - u_origin) * shape);',
    '  float when = rim < 1.0 ? 0.1 + 0.45 * rim : 0.4 + 1.9 * pow(ringAt, 0.85);',
    '  float late = u_late.z > 0.0 ? 1.0 - smoothstep(0.7, 1.0, length((uv - u_late.xy) * shape) / u_late.z) : 0.0;',
    '  when = mix(when, 2.3, late) + 0.1 * h.z;',
    '  float pop = clamp((u_t - when) / 0.5, 0.0, 1.0);',
    '  if (pop <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
    '  float lit = smoothstep(0.0, 0.3, pop);',
    '  float settle = smoothstep(0.0, 1.0, pop);',
    '  vec2 pos = home;',
    '  pos.y -= late * u_late.w * u_rect.w * (1.0 - settle) * (1.0 - settle);',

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
    '    if (rim < 1.0 && u_ospin.z > 0.0) {',
    '      spot = fromDisc(toDisc(uv) * 0.9, u_ospin, u_otilt, u_orect);',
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

    // The pointer and the ring from a click push nearby tiles away.
    '  vec2 d = pos - u_ptr.xy;',
    '  float dl = max(length(d), 1e-3);',
    '  float near = max(0.0, 1.0 - dl / (120.0 * u_dpr));',
    '  vec2 push = d / dl * u_ptr.z * near * near * 44.0 * u_dpr * (0.35 + 1.3 * k.x);',
    '  vec2 w = pos - u_wave.xy;',
    '  float wl = max(length(w), 1e-3);',
    '  float ring = (wl - u_wave.z * 900.0 * u_dpr) / (46.0 * u_dpr);',
    '  push += w / wl * exp(-ring * ring) * exp(-u_wave.z * 2.4) * step(0.0, u_wave.z) * 30.0 * u_dpr * (0.3 + 1.4 * k.y);',
    '  pos += push;',

    // Tiles in the air or pushed aside are round dots of their colour.
    '  float loose = max(smoothstep(0.4, 2.0, length(push) / u_dpr), lifted);',
    '  float form = smoothstep(0.35, 1.0, pop) * (1.0 - loose) * (1.0 - smoothstep(0.0, 0.12, away));',
    '  vec2 tile = u_rect.zw / u_grid;',
    '  float full = max(tile.x, tile.y) + 1.5;',
    '  float star = u_dpr * mix(1.3, 3.2, pow(k.z, 5.0));',
    '  float size = mix(star, full * 0.85, 1.0 - 0.5 * lifted) * mix(0.3, 1.0, lit);',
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
    '  float flash = 1.0 + 1.4 * (1.0 - smoothstep(0.1, 0.8, pop));',
    '  v_dot = mix(avg / lum * min(1.0, lum * 1.5), other, carried) * (1.0 + 0.6 * flight) * vis * blink * lit * flash;',
    '  v_uv = uv;',
    '  v_center = pos;',
    '  v_form = form;',
    '  v_side = f < 0.5 ? 1.0 : -1.0;',
    '}'
  ].join('\n');

  var FRAG = [
    '#version 300 es',
    'precision highp float;',
    'uniform vec3 u_base;',
    'uniform float u_gain;',
    'uniform float u_lod;',
    'uniform float u_time;',
    ART,
    'flat in vec2 v_uv;',
    'flat in vec2 v_center;',
    'flat in vec3 v_dot;',
    'flat in float v_form;',
    'flat in float v_side;',
    'flat in float v_star;',
    'out vec4 color;',

    'float grain(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float drift(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + 1.0), f.x), f.y);',
    '}',

    'void main() {',
    '  vec2 off = (gl_FragCoord.xy - v_center) / u_rect.zw;',
    '  vec2 p = v_uv + vec2(off.x * v_side, off.y);',
    '  vec3 piece = art(p, u_lod);',

    // Lone specks in the dark are stars: each brightens and dims at its own pace.
    '  vec3 sky = textureLod(u_art, p, 5.0).rgb;',
    '  float lone = 1.0 - smoothstep(0.025, 0.09, max(sky.r, max(sky.g, sky.b)));',
    '  vec2 q = p * vec2(textureSize(u_art, 0));',
    '  float beat = 0.5 + 0.5 * sin(u_time * (0.7 + 1.5 * drift(q / 90.0 + 7.0)) + 30.0 * drift(q / 60.0));',
    '  piece *= mix(1.0, 0.5 + 1.3 * beat * beat, lone);',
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

  var NAMES = ['u_art', 'u_other', 'u_orect', 'u_ospin', 'u_otilt', 'u_morph', 'u_near', 'u_origin', 'u_late', 'u_stars', 'u_rect', 'u_grid', 'u_res', 'u_dpr', 'u_t', 'u_time', 'u_flip', 'u_seed', 'u_ptr', 'u_wave',
    'u_spin', 'u_spin2', 'u_base', 'u_gain', 'u_lod', 'u_pulse', 'u_sharp'];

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
      if (!r.width && layer.rect[2]) return;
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
      var mirrored = layer.flipView === view ? 1 : 0;
      if (still) {
        layer.t = on ? END : 0;
        layer.flip = mirrored;
        return;
      }
      layer.t = toward(layer.t, on ? END : 0, dt * (on ? (layer.slow ? 1 : 1.55) : 2.8));
      if (layer.t >= END) layer.slow = false;
      layer.flip = toward(layer.flip, mirrored, dt / 1.9);
    });
  }

  function draw() {
    var still = reduced.matches;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(loc.u_res, width, height);
    gl.uniform1f(loc.u_dpr, dpr);
    gl.uniform1f(loc.u_time, clock);
    gl.uniform3f(loc.u_ptr, ptr.x, ptr.y, still ? 0 : ptr.on);
    gl.uniform3f(loc.u_wave, ripple.x, ripple.y, clock - ripple.at);
    layers.forEach(function (layer) {
      if (!layer.tex || layer.t <= 0) return;
      var spin = layer.spin;
      var mate = mateOf(layer);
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
      gl.uniform1f(loc.u_flip, layer.flip);
      gl.uniform1f(loc.u_seed, layer.seed);
      gl.uniform1f(loc.u_gain, layer.gain);
      gl.uniform1f(loc.u_lod, layer.lod);
      gl.uniform1f(loc.u_sharp, layer.sharp);
      gl.uniform2f(loc.u_origin, layer.origin[0], 1 - layer.origin[1]);
      gl.uniform1f(loc.u_stars, layer.stars);
      var late = layer.late;
      gl.uniform4f(loc.u_late, late ? late[0] : 0, late ? 1 - late[1] : 0, late ? late[2] : 0, late ? late[3] : 0);
      if (spin) {
        gl.uniform4f(loc.u_spin, spin[0], 1 - spin[1], spin[2], spin[3]);
        var unwind = 2.2 * Math.pow(1 - Math.min(1, layer.t / 2.4), 3);
        gl.uniform4f(loc.u_spin2, spin[4] * Math.PI / 180, (clock * spin[5] % 1) * 2 * Math.PI + unwind, spin[6] || 0, spin[7] || 0);
        gl.uniform1f(loc.u_pulse, 1 - (spin[8] || 0) * (0.5 + 0.5 * Math.sin(clock * 1.1)));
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
  var waiting = layers.filter(shown).length;

  arrived = function (layer) {
    if (!prog || !upload(layer)) return;
    measure();
    if (live) return wake();
    if (--waiting > 0) return;
    live = true;
    root.classList.add('art-live');
    canvas.classList.add('is-live');
    draw();
    wake();
    var rest = function () { layers.forEach(function (l) { fetchArt(l, arrived); }); };
    if (window.requestIdleCallback) requestIdleCallback(rest, { timeout: 4000 });
    else setTimeout(rest, 2500);
  };

  function aim(e) {
    ptr.tx = e.clientX * dpr;
    ptr.ty = (window.innerHeight - e.clientY) * dpr;
    if (!ptr.want) { ptr.x = ptr.tx; ptr.y = ptr.ty; }
    ptr.want = 1;
    wake();
  }

  if (!build()) {
    layers.forEach(function (layer) { fetchArt(layer, function () {}); });
    return;
  }
  measure();
  layers.forEach(function (layer) { if (shown(layer)) fetchArt(layer, arrived); });

  var passive = { passive: true };
  window.addEventListener('resize', function () { measure(); wake(); }, passive);
  window.addEventListener('scroll', function () { measure(); wake(); }, passive);
  window.addEventListener('pointermove', aim, passive);
  window.addEventListener('pointerdown', function (e) {
    aim(e);
    ripple.x = ptr.tx;
    ripple.y = ptr.ty;
    ripple.at = clock;
  }, passive);
  window.addEventListener('pointerup', function (e) { if (e.pointerType === 'touch') { ptr.want = 0; wake(); } }, passive);
  root.addEventListener('pointerleave', function () { ptr.want = 0; wake(); }, passive);
  reduced.addEventListener('change', wake);
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); prog = null; });
  canvas.addEventListener('webglcontextrestored', function () {
    if (!build()) return;
    layers.forEach(function (layer) { if (layer.tex) upload(layer); });
    last = 0;
    wake();
  });
})();
