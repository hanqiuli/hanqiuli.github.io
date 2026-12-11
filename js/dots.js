// Switches between the views of the page and draws their illustrations as thousands of small
// tiles: scattered like stars at first, then gathered into the pictures, and loose again
// around the pointer.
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

  var measure = function () {}, wake = measure, arrived = measure;
  var swap = 0;

  function route() {
    var next = current();
    if (next === view) return;
    view = next;
    layers.forEach(function (layer) { layer.slow = false; });
    root.classList.add('leaving');
    clearTimeout(swap);
    swap = setTimeout(function () {
      root.dataset.view = view;
      root.classList.remove('leaving');
      root.style.setProperty('--lead', '0.3s');
      retitle();
      window.scrollTo(0, 0);
      measure();
    }, reduced.matches ? 0 : 240);
    layers.forEach(function (layer) { if (shown(layer)) fetchArt(layer, arrived); });
    wake();
  }
  window.addEventListener('hashchange', route);

  var gl = canvas && layers.length && canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) {
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    return;
  }

  var TILE = 4;
  var END = 4.7;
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
    'vec2 fromDisc(vec2 e) {',
    '  e *= u_spin.z;',
    '  e.y *= u_spin.w;',
    '  float c = cos(u_spin2.x), s = sin(u_spin2.x);',
    '  return u_spin.xy + vec2(c * e.x - s * e.y, s * e.x + c * e.y) / vec2(u_rect.z / u_rect.w, 1.0);',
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
    '  vec2 q = fromDisc(vec2(c * e.x + s * e.y, c * e.y - s * e.x));',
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
    ART,
    'flat out vec2 v_uv;',
    'flat out vec2 v_center;',
    'flat out vec3 v_dot;',
    'flat out float v_form;',
    'flat out float v_side;',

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
    '  bool turning = u_spin.z > 0.0 && length(toDisc(uv)) < 1.05;',
    '  if (lum < 0.012 && !turning) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
    '  lum = max(lum, 0.012);',

    '  vec4 h = hash4(cell + u_seed);',
    '  vec4 k = hash4(cell.yx + u_seed + 71.0);',
    '  float reach = length(uv - 0.5) * 1.3;',

    // A mirrored picture turns each tile into a dot, then sends it in an arc to the opposite side.
    '  float turn = clamp(u_flip * 1.7 - 0.7 * mix(k.w, uv.x, 0.5), 0.0, 1.0);',
    '  float f = smoothstep(0.14, 0.86, turn);',
    '  float air = sin(3.14159 * f);',
    '  float lifted = smoothstep(0.0, 0.14, turn) * smoothstep(1.0, 0.86, turn);',
    '  vec2 home = u_rect.xy + uv * u_rect.zw;',
    '  home.x = mix(home.x, 2.0 * u_rect.x + u_rect.z - home.x, f) + air * (h.x - 0.5) * 0.45 * u_res.x;',
    '  home.y += air * (0.03 + 0.2 * h.w * h.w) * u_res.y;',

    // Flight from a random spot on the screen to the tile's place, the middle of the picture first.
    '  vec2 from = h.xy * u_res;',
    '  float s = clamp((u_t - 0.35 - 1.2 * mix(h.z, reach, 0.55)) / 2.2, 0.0, 1.0);',
    '  s = s * s * s * (s * (6.0 * s - 15.0) + 10.0);',
    '  vec2 way = home - from;',
    '  vec2 pos = mix(from, home, s) + vec2(-way.y, way.x) * sin(3.14159 * s) * (0.05 + 0.22 * h.w);',
    '  pos += (1.0 - s) * 6.0 * u_dpr * vec2(sin(u_time * 0.7 + h.x * 40.0), cos(u_time * 0.6 + h.y * 40.0));',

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

    // A gathered tile is a round dot of its colour; a sweep from the middle then sharpens the dots
    // into the picture. Tiles in the air or pushed aside stay dots.
    '  float loose = max(smoothstep(0.4, 2.0, length(push) / u_dpr), lifted);',
    '  float form = smoothstep(0.0, 0.7, u_t - 3.25 - 0.6 * reach - 0.15 * h.z) * (1.0 - loose);',
    '  vec2 tile = u_rect.zw / u_grid;',
    '  float full = max(tile.x, tile.y) + 1.5;',
    '  float star = u_dpr * mix(1.3, 3.2, pow(k.z, 5.0));',
    '  float size = mix(star, full * 0.85, smoothstep(0.5, 1.0, s) * (1.0 - 0.5 * lifted));',
    '  gl_PointSize = mix(size, full, form);',
    '  gl_Position = vec4(pos / u_res * 2.0 - 1.0, 0.0, 1.0);',

    '  float glow = mix(mix(0.22, 1.0, pow(k.w, 3.0)), min(1.0, lum * 1.5), s);',
    '  float blink = 0.8 + 0.2 * sin(u_time * (1.0 + 2.0 * k.x) + 50.0 * h.x);',
    '  v_dot = avg / lum * glow * blink * smoothstep(0.0, 0.5, u_t);',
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
    ART,
    'flat in vec2 v_uv;',
    'flat in vec2 v_center;',
    'flat in vec3 v_dot;',
    'flat in float v_form;',
    'flat in float v_side;',
    'out vec4 color;',

    'void main() {',
    '  vec2 off = (gl_FragCoord.xy - v_center) / u_rect.zw;',
    '  vec3 piece = art(v_uv + vec2(off.x * v_side, off.y), u_lod);',
    '  vec3 speck = v_dot * smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5));',
    '  color = vec4(u_base + mix(speck, piece, v_form) * u_gain, 1.0);',
    '}'
  ].join('\n');

  var NAMES = ['u_rect', 'u_grid', 'u_res', 'u_dpr', 'u_t', 'u_time', 'u_flip', 'u_seed', 'u_ptr', 'u_wave',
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

  function toward(value, goal, step) {
    return value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);
  }

  // Moves every layer along its timeline: forward while its view is shown, back when it is not.
  function advance(dt) {
    var still = reduced.matches;
    layers.forEach(function (layer) {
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
      gl.bindTexture(gl.TEXTURE_2D, layer.tex);
      gl.uniform4fv(loc.u_rect, layer.rect);
      gl.uniform2f(loc.u_grid, layer.cols, layer.rows);
      gl.uniform1f(loc.u_t, layer.t);
      gl.uniform1f(loc.u_flip, layer.flip);
      gl.uniform1f(loc.u_seed, layer.seed);
      gl.uniform1f(loc.u_gain, layer.gain);
      gl.uniform1f(loc.u_lod, layer.lod);
      gl.uniform1f(loc.u_sharp, layer.sharp);
      if (spin) {
        gl.uniform4f(loc.u_spin, spin[0], 1 - spin[1], spin[2], spin[3]);
        gl.uniform4f(loc.u_spin2, spin[4] * Math.PI / 180, (clock * spin[5] % 1) * 2 * Math.PI, spin[6] || 0, spin[7] || 0);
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
