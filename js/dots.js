// The artwork is made of tiles that become individual particles in motion.
(function () {
  var root = document.documentElement;
  var canvas = document.getElementById('cosmos');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var store = window.ART = window.ART || {};

  var cleanUrls = location.protocol !== 'file:';

  function viewForUrl() {
    var p = location.pathname;
    return (location.hash === '#projects' || /^\/projects(?:\/|\.html)?$/i.test(p) || /\/projects\.html$/i.test(p))
      ? 'projects' : 'home';
  }

  function current() {
    var next = viewForUrl();
    if (cleanUrls) {
      var target = next === 'projects' ? '/projects' : '/';
      if (location.pathname !== target || location.href.indexOf('#') >= 0) {
        try { history.replaceState(history.state, '', target + location.search); } catch (e) { /* sandbox */ }
      }
    } else if (!location.hash && location.href.endsWith('#')) {
      try { history.replaceState(history.state, '', location.href.slice(0, -1)); } catch (e) { /* file origin */ }
    }
    return next;
  }

  function retitle() {
    var section = document.querySelector('.view-' + view);
    if (section && section.dataset.title) document.title = section.dataset.title;
  }

  document.querySelectorAll('a[data-email]').forEach(function (a) {
    a.href = 'mailto:' + a.dataset.email.replace('|', '@');
  });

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

  function decode(img) {
    return img.decode ? img.decode() : new Promise(function (ok) { img.onload = ok; });
  }

  // Gives the layer's image its picture, fetching the script that holds it when needed.
  function fetchArt(layer, done) {
    if (layer.asked || !enabled(layer)) return;
    // Without WebGL, CSS supplies day art. Load night pictures only for the visible view.
    if (!gl && layer.img.dataset.src && (root.dataset.theme === 'light' || !shown(layer))) return;
    layer.asked = true;
    function have() {
      var img = layer.img;
      if (!store[layer.name]) return stills();
      img.src = store[layer.name];
      var images = [decode(img)];
      if (gl && store.ink && store.ink[layer.name]) {
        layer.ink = new Image();
        layer.ink.src = store.ink[layer.name].mask;
        images.push(decode(layer.ink));
      }
      Promise.all(images).then(function () {
        layer.ready = true;
        done(layer);
      }, stills);
    }
    if (store[layer.name]) return have();
    if (!layer.img.dataset.src) return stills();
    var script = document.createElement('script');
    script.src = layer.img.dataset.src;
    script.onload = have;
    script.onerror = stills;
    document.head.appendChild(script);
  }

  var measure = function () {}, wake = measure, arrived = wakeSky, pair = measure;
  var swap = 0;

  // Night and day. After the theme changes, daylight() runs from 0 (night) to 1 (day), or back,
  // over SHIFT seconds; everything drawn here follows it.
  var SHIFT = 1.8;
  var shift = { from: 0, goal: root.dataset.theme === 'light' ? 1 : 0, at: -10 };
  shift.from = shift.goal;

  function daylight() {
    var p = reduced.matches ? 1 : Math.min(1, (performance.now() / 1000 - shift.at) / SHIFT);
    return shift.from + (shift.goal - shift.from) * p;
  }

  // The sun's place on the screen in CSS pixels: the moon over the skyline, or the rover's lamp.
  function sunSpot() {
    var layer = layers.filter(function (l) { return shown(l) && l.rect[2] && (l.late || l.name === 'rover'); })[0];
    if (!layer) return { x: innerWidth * 0.35, y: innerHeight * 0.8 };
    var spot = layer.late || layer.origin;
    return {
      x: (layer.rect[0] + layer.rect[2] * spot[0]) / dpr,
      y: (height - layer.rect[1] - layer.rect[3] * (1 - spot[1])) / dpr
    };
  }

  // How far into day one place on the screen is (CSS pixels), 0 to 1. Daylight may reach
  // some places before others; the sky and the pictures both ask here so they agree.
  function lit(x, y) {
    var day = daylight();
    if (day <= 0 || day >= 1) return day;
    // A soft-edged circle of day grows from the sun until it has passed the farthest corner.
    var sun = sunSpot();
    var reach = Math.hypot(Math.max(sun.x, innerWidth - sun.x), Math.max(sun.y, innerHeight - sun.y));
    var front = 1.3 * day * day * (3 - 2 * day);
    return Math.max(0, Math.min(1, (front - Math.hypot(x - sun.x, y - sun.y) / reach) / 0.3));
  }

  window.addEventListener('themechange', function (e) {
    var goal = e.detail.theme === 'light' ? 1 : 0;
    shift.from = live && !reduced.matches ? daylight() : goal;
    shift.goal = goal;
    shift.at = performance.now() / 1000;
    root.classList.toggle('shifting', shift.from !== goal);
    if (!gl && !goal) layers.forEach(function (layer) { fetchArt(layer, arrived); });
    wake();
    wakeSky();
  });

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
    portraitAt = wishAt = -10;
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
  function navigate(targetView) {
    if (cleanUrls) {
      var target = targetView === 'projects' ? '/projects' : '/';
      if (location.pathname !== target || location.href.indexOf('#') >= 0) {
        history.pushState(null, '', target + location.search);
      }
    } else if (targetView === 'projects') {
      if (location.hash !== '#projects') location.hash = '#projects';
    } else if (/\/projects\.html$/i.test(location.pathname)) {
      location.href = 'index.html';
      return;
    } else if (location.href.indexOf('#') >= 0) {
      try { history.pushState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
    route();
  }

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest && e.target.closest('a[data-nav]');
    if (!link) return;
    e.preventDefault();
    navigate(link.dataset.nav === 'projects' ? 'projects' : 'home');
  });
  window.addEventListener('popstate', route);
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
  var foreground = 'button, a, h1, .bio, .project, .social';
  var wishAt = -10, nextMeteor = 6, meteors = [];
  var stars = Array.from({ length: 240 }, function () {
    return { x: Math.random(), y: Math.random(), depth: Math.random(), phase: Math.random() * 6.28 };
  });
  // By day the pen draws in ink on paper; by night it stipples cosmic nebula wisps.
  var GRAPHITE = '#262a36', RUST = '#b4532a', GOLD = '#8a6410';
  var NEBULA_BLUE = '#8faae0', NEBULA_SLATE = '#a8b7dc', STARLIGHT = '#e8d5b0';
  var NEBULA_COLORS = [NEBULA_BLUE, NEBULA_SLATE, STARLIGHT];
  var flocks = [], clouds = [], wisps = [], puffs = [], cut = '', lastDrift = 0;
  var sun = { x: 0, y: 0, r: 0, up: 0, held: 0, tries: 0 };

  function dot(x, y, size, opacity, color) {
    pen.globalAlpha = opacity;
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, size, 0, 2 * Math.PI);
    pen.fill();
  }

  function stroke(x, y, c, s, from, to, opacity) {
    pen.globalAlpha = opacity;
    pen.beginPath();
    pen.moveTo(x + c * from, y + s * from);
    pen.lineTo(x + c * to, y + s * to);
    pen.stroke();
  }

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
    opacity *= 1 - lit(points[0].x, points[0].y);
    if (opacity <= 0) return;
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
    var night = 1 - lit(x, y);
    if (night <= 0) return true;
    var tail = Math.min(0.32, f) * (1 - t);
    var a = x - m.dx * tail, b = y - m.dy * tail;
    var gradient = pen.createLinearGradient(a, b, x, y);
    gradient.addColorStop(0, '#91b5ff00');
    gradient.addColorStop(0.7, '#ffd39aba');
    gradient.addColorStop(1, '#fff5df');
    var glow = Math.sin(t * Math.PI) * night;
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

  function dice(seed) {
    return function () {
      seed = seed * 16807 % 2147483647;
      return seed / 2147483647;
    };
  }

  // Smooth noise between 0 and 1.
  function haze(x, y, seed) {
    function at(i, j) {
      var n = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
      return n - Math.floor(n);
    }
    var i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  }

  // Day's stars are clouds, stippled like the pictures: a few swells along a level base, in
  // fine dots whose number makes the form. They crowd under each swell, in the folds between
  // swells and along the base, and thin towards the top until only paper is left. A dot's
  // rank is its turn to appear as the cloud gathers.
  function billow(width, seed) {
    var rnd = dice(seed), tall = width * (0.34 + 0.1 * rnd()), base = tall;
    var swells = [], count = 5 + Math.floor(3 * rnd()), peak = 0.3 + 0.4 * rnd();
    for (var i = 0; i < count; i++) {
      var along = (i + 0.2 + 0.6 * rnd()) / count, arch = Math.exp(-Math.pow((along - peak) / 0.32, 2));
      var r = tall * (0.17 + 0.5 * arch * (0.6 + 0.4 * rnd()));
      swells.push({ x: width * (0.14 + 0.72 * along), y: base - r * (0.25 + 0.45 * rnd()), r: r, squat: 0.9 + 0.3 * rnd(), shade: 1 });
    }
    // Smaller swells ride on the shoulders of the first ones.
    for (i = 0; i < count; i++) {
      var under = swells[i], lift = 0.4 + 0.35 * rnd();
      swells.push({ x: under.x + under.r * (rnd() - 0.5), y: under.y - under.r * lift, r: under.r * (0.38 + 0.3 * rnd()), squat: 1, shade: 0.6 });
    }
    // Room is left above the highest swell.
    var top = Math.min.apply(null, swells.map(function (swell) { return swell.y - swell.r; })) - 0.07 * width;
    swells.forEach(function (swell) { swell.y -= top; });
    base -= top;
    var grain = width * 0.11, step = 1.3, across = Math.ceil(width / step), dots = [];
    for (var n = across * Math.ceil((base + 6) / step) - 1; n >= 0; n--) {
      var x = (n % across + rnd()) * step, y = (Math.floor(n / across) + rnd()) * step;
      var turn = (n % across * 0.7548777 + Math.floor(n / across) * 0.5698403) % 1, warm = rnd();
      var floor = Math.min(1, (base + 2 * Math.sin(x * 0.06 + seed) - y) / 4);
      if (floor <= 0) continue;
      var wx = x + grain * 0.9 * (haze(x / grain, y / grain, seed) - 0.5);
      var wy = y + grain * 0.9 * (haze(x / grain + 9, y / grain + 4, seed) - 0.5);
      var depth = -1, next = -1, shade = 0;
      for (var s = 0; s < swells.length; s++) {
        var swell = swells[s], q = 1 - Math.hypot(wx - swell.x, (wy - swell.y) * swell.squat) / swell.r;
        if (q > depth) {
          next = depth;
          depth = q;
          shade = swell.shade * Math.max(0, Math.min(1, ((wy - swell.y) / swell.r + 0.6) / 1.3));
        } else if (q > next) next = q;
      }
      depth += 0.2 * (haze(x / grain * 2.7, y / grain * 2.7, seed + 3) - 0.5);
      if (depth <= 0) continue;
      var rise = Math.min(1, (base - y) / tall), low = Math.max(0, 1 - rise / 0.45);
      var body = Math.min(1, depth / (0.2 + 0.3 * rise));
      var fold = next > 0 ? Math.exp(-Math.pow((depth - next) / 0.09, 2)) : 0;
      var density = floor * body * body * (3 - 2 * body) *
        Math.min(0.8, 0.09 - 0.05 * rise + 0.5 * Math.pow(shade, 1.4) + 0.3 * low * low + 0.18 * fold);
      if (turn < density) dots.push({ x: x, y: y, rank: turn / density, warm: warm < 0.18 * low * low * low });
    }
    return { w: width, h: base + 6, dots: dots };
  }

  // Prints a day cloud once, in three sheets of dots that can be laid down one after another.
  function press(form, scale) {
    var sheets = [0, 1, 2].map(function () {
      var sheet = document.createElement('canvas');
      sheet.width = Math.ceil(form.w * scale);
      sheet.height = Math.ceil(form.h * scale);
      return sheet.getContext('2d');
    });
    form.dots.forEach(function (d) {
      var ink = sheets[Math.floor(d.rank * 3)];
      ink.fillStyle = d.warm ? RUST : GRAPHITE;
      ink.fillRect(d.x * scale, d.y * scale, 1.15 * scale, 1.15 * scale);
    });
    return sheets.map(function (ink) { return ink.canvas; });
  }

  // Night's wisps are sheer cosmic stardust ribbons: an elongated curving filament with a faint
  // braided tendril, tapered to dust at both ends and edges, with sparse pinpoint stars along the spine.
  function nebula(width, seed) {
    var rnd = dice(seed), tall = width * (0.23 + 0.065 * rnd()), h = Math.ceil(tall);
    var tilt = (rnd() - 0.5) * 0.42 * tall;
    var waves = 1.15 + 0.75 * rnd(), phase = rnd() * 6.28;
    var amp1 = tall * (0.16 + 0.08 * rnd()), amp2 = tall * (0.04 + 0.04 * rnd()), phase2 = rnd() * 6.28;
    function rawSpine(u) {
      return tilt * (u - 0.5)
        + amp1 * Math.sin(u * Math.PI * waves + phase)
        + amp2 * Math.sin(u * Math.PI * (waves * 1.9 + 0.6) + phase2);
    }
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i <= 24; i++) {
      var sy = rawSpine(i / 24);
      if (sy < lo) lo = sy;
      if (sy > hi) hi = sy;
    }
    var span = Math.max(1, hi - lo), mid = (lo + hi) * 0.5, scaleY = Math.min(1, 0.46 * tall / span);
    function spine(u) {
      return tall * 0.5 + (rawSpine(u) - mid) * scaleY;
    }
    var forkSign = rnd() < 0.5 ? 1 : -1, forkAt = 0.28 + 0.44 * rnd();
    var forkLift = tall * (0.15 + 0.09 * rnd()) * forkSign, forkSpan = 0.24 + 0.16 * rnd();
    function branch(u) {
      return spine(u) + forkLift * Math.exp(-Math.pow((u - forkAt) / forkSpan, 2)) * Math.sin(Math.PI * u);
    }
    var skew = 0.72 + 0.56 * rnd(), grainX = width * 0.17, grainY = tall * 0.36;
    var step = 1.45, across = Math.ceil(width / step), rows = Math.ceil(h / step), dots = [];
    for (var n = across * rows - 1; n >= 0; n--) {
      var gx = n % across, gy = Math.floor(n / across);
      var x = (gx + rnd()) * step, y = (gy + rnd()) * step;
      var turn = (gx * 0.7548777 + gy * 0.5698403) % 1, pick = rnd(), glintRoll = rnd();
      var edgeX = Math.min(1, x / (0.06 * width), (width - x) / (0.06 * width));
      var edgeY = Math.min(1, y / (0.12 * tall), (tall - y) / (0.12 * tall));
      if (edgeX <= 0 || edgeY <= 0) continue;
      edgeX = edgeX * edgeX * (3 - 2 * edgeX);
      edgeY = edgeY * edgeY * (3 - 2 * edgeY);
      var wx = x + width * 0.05 * (haze(x / grainX, y / grainY, seed) - 0.5);
      var wy = y + tall * 0.22 * (haze(x / grainX + 8.3, y / grainY + 3.7, seed + 5) - 0.5);
      var u = Math.max(0, Math.min(1, wx / width));
      var along = Math.pow(Math.sin(Math.PI * Math.pow(u, skew)), 1.3);
      if (along <= 0.01) continue;
      var cy1 = spine(u), cy2 = branch(u);
      var pinch = 0.65 + 0.65 * haze(u * 3.6, 0.7, seed + 13);
      var hw1 = tall * (0.085 + 0.045 * along) * pinch, hw2 = hw1 * 0.62;
      var d1 = Math.abs(wy - cy1), d2 = Math.abs(wy - cy2);
      var core = Math.max(Math.exp(-Math.pow(d1 / hw1, 2)), 0.72 * Math.exp(-Math.pow(d2 / hw2, 2)));
      var halo = Math.max(Math.exp(-Math.pow(d1 / (hw1 * 2.45), 2)), 0.62 * Math.exp(-Math.pow(d2 / (hw2 * 2.2), 2)));
      if (halo < 0.04) continue;
      var streak = haze(wx / (width * 0.085), (wy - cy1) / (tall * 0.13), seed + 23);
      var density = edgeX * edgeY * along * Math.min(0.62, 0.48 * core * (0.45 + 0.95 * streak * streak) + 0.12 * halo);
      if (turn < density) {
        var spark = core > 0.52 && glintRoll < 0.042 * core;
        var tone = spark ? (glintRoll < 0.024 * core ? 2 : 1)
          : core > 0.35 && pick < 0.16 * core ? 2
          : pick < 0.42 ? 1 : 0;
        var size = spark ? 1.3 + 0.3 * rnd() : 0.9 + 0.22 * core;
        dots.push({ x: x, y: y, rank: turn / density, tone: tone, size: size, spark: spark, core: core });
      }
    }
    return { w: width, h: h, dots: dots };
  }

  // Prints a nebula wisp once across three progressive reveal sheets of fine stardust.
  function pressNebula(form, scale) {
    var sheets = [0, 1, 2].map(function () {
      var sheet = document.createElement('canvas');
      sheet.width = Math.ceil(form.w * scale);
      sheet.height = Math.ceil(form.h * scale);
      return sheet.getContext('2d');
    });
    form.dots.forEach(function (d) {
      var ink = sheets[Math.floor(d.rank * 3)], x = d.x * scale, y = d.y * scale, s = d.size * scale;
      ink.fillStyle = NEBULA_COLORS[d.tone];
      if (d.spark) {
        ink.globalAlpha = 0.28;
        ink.beginPath();
        ink.arc(x, y, 1.15 * s, 0, 2 * Math.PI);
        ink.fill();
        ink.globalAlpha = 1;
        ink.beginPath();
        ink.arc(x, y, 0.52 * s, 0, 2 * Math.PI);
        ink.fill();
      } else {
        ink.globalAlpha = 0.55 + 0.45 * d.core;
        ink.fillRect(x, y, s, s);
      }
    });
    return sheets.map(function (ink) { return ink.canvas; });
  }

  // The clouds' and wisps' forms and widths, widest first. A phone shows two, a wide screen all five.
  var CLOUDS = [[21, 0.27], [16, 0.2], [14, 0.16], [35, 0.125], [5, 0.1]];
  var WISPS = [[31, 0.29], [19, 0.23], [47, 0.18], [13, 0.145], [59, 0.115]];

  // Everything a cloud keeps off: the text, the buttons and the ink of the pictures in view.
  function taken(text, top) {
    var boxes = [{ left: text.left, right: text.right, top: top, bottom: text.bottom }];
    [portrait, document.getElementById('sound'), document.getElementById('theme')].forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.width && (el !== portrait || view === 'home')) boxes.push(r);
    });
    layers.forEach(function (layer) {
      if (layer.inflow || !shown(layer) || !enabled(layer)) return;
      var r = layer.img.getBoundingClientRect();
      if (!store.ink) return boxes.push(r);
      store.ink[layer.name].boxes.forEach(function (run) {
        boxes.push({ left: r.left + r.width * run[0], right: r.left + r.width * run[2], top: r.top + r.height * run[1], bottom: r.top + r.height * run[3] });
      });
    });
    return boxes;
  }

  // How clear a cloud at a place would be of those boxes: 0 touching, 1 well away.
  function room(c, x, y, boxes, clear) {
    var open = 1;
    for (var i = 0; i < boxes.length && open > 0; i++) {
      var b = boxes[i];
      open = Math.min(open, Math.max(b.left - x - 0.9 * c.w, x + 0.1 * c.w - b.right, b.top - y - c.h, y + 0.2 * c.h - b.bottom) / clear);
    }
    return Math.max(0, open);
  }

  // Keeps day's clouds and night's nebula wisps. Each is printed once, forms in open sky and
  // drifts gently; one that comes too near text or a picture thins away and forms elsewhere.
  function drift(now, still, w, h, scale, text, top) {
    var unit = Math.max(620, Math.min(w, 1700)), count = w < 700 ? 2 : w < 1100 ? 3 : w < 1500 ? 4 : 5;
    var key = [count, Math.round(unit / 60), scale].join();
    if (key !== cut) {
      clouds = [];
      wisps = [];
      cut = key;
    }
    var placed = layers.every(function (l) { return !shown(l) || !enabled(l) || l.img.getBoundingClientRect().height; });
    var boxes = taken(text, top), clear = 0.03 * unit;
    var step = still ? 0 : Math.min(0.1, now - lastDrift);
    lastDrift = now;
    var d = daylight();
    if (d > 0 || clouds.some(function (c) { return c.vis > 0.01; })) {
      for (var made = 0; clouds.length < count && (still || !made); made++) {
        var kind = CLOUDS[clouds.length], form = billow(kind[1] * unit, kind[0]);
        clouds.push({ sheets: press(form, scale), w: form.w, h: form.h, x: 0, y: 0, vis: 0, set: false, speed: 1.2 + 10 * kind[1] });
      }
      clouds.forEach(function (c) {
        for (var tries = 0; !c.set && placed && tries < 16; tries++) {
          var x = Math.random() * (w - 0.5 * c.w) - 0.25 * c.w, y = h * 0.025 + Math.random() * Math.max(0, h * 0.44 - c.h);
          var others = clouds.filter(function (o) { return o.set; }).map(function (o) {
            return { left: o.x + 0.2 * o.w, right: o.x + 0.8 * o.w, top: o.y + 0.3 * o.h, bottom: o.y + 0.8 * o.h };
          });
          if (room(c, x, y, boxes.concat(others), clear) < 1) continue;
          c.x = x;
          c.y = y;
          c.set = true;
        }
        if (!c.set) return;
        c.x += c.speed * step;
        if (c.x > w + 20) c.x = -c.w - 20;
        var open = room(c, c.x, c.y, boxes, clear), goal = open * lit(c.x + c.w / 2, c.y + 0.6 * c.h);
        c.vis = still ? goal : c.vis + (goal - c.vis) * 0.1;
        if (!open && c.vis < 0.01) c.set = false;
        c.sheets.forEach(function (sheet, k) {
          pen.globalAlpha = 0.5 * Math.max(0, Math.min(1, 3 * c.vis - k));
          if (pen.globalAlpha > 0) pen.drawImage(sheet, c.x, c.y, sheet.width / scale, sheet.height / scale);
        });
      });
    }
    if (d < 1 || wisps.some(function (n) { return n.vis > 0.01; })) {
      for (var built = 0; wisps.length < count && (still || !built); built++) {
        var spec = WISPS[wisps.length], ribbon = nebula(spec[1] * unit, spec[0]);
        wisps.push({ sheets: pressNebula(ribbon, scale), w: ribbon.w, h: ribbon.h, x: 0, y: 0, vis: 0, set: false, speed: 0.8 + 6 * spec[1] });
      }
      wisps.forEach(function (n) {
        for (var tries = 0; !n.set && placed && tries < 24; tries++) {
          var x = Math.random() * (w - 0.5 * n.w) - 0.25 * n.w, y = h * 0.03 + Math.random() * Math.max(0, h * 0.5 - n.h);
          var others = wisps.filter(function (o) { return o.set; }).map(function (o) {
            return { left: o.x + 0.1 * o.w, right: o.x + 0.9 * o.w, top: o.y + 0.15 * o.h, bottom: o.y + 0.85 * o.h };
          });
          if (room(n, x, y, boxes.concat(others), clear) < 1) continue;
          n.x = x;
          n.y = y;
          n.set = true;
        }
        if (!n.set) return;
        n.x += n.speed * step;
        if (n.x > w + 20) n.x = -n.w - 20;
        var open = room(n, n.x, n.y, boxes, clear);
        var day = lit(n.x + n.w / 2, n.y + 0.5 * n.h);
        var goal = open * (1 - day);
        n.vis = still ? goal : n.vis + (goal - n.vis) * 0.1;
        if (!open && n.vis < 0.01) n.set = false;
        if (day >= 0.995) return;
        n.sheets.forEach(function (sheet, k) {
          var layer = Math.max(0, Math.min(1, 3 * n.vis - k));
          if (layer <= 0) return;
          pen.globalAlpha = 0.42 * layer * (1 - day);
          pen.drawImage(sheet, n.x, n.y, sheet.width / scale, sheet.height / scale);
        });
      });
    }
    pen.globalAlpha = 1;
    return placed;
  }

  // A click in open sky: by day loose dots gather into a small cloud; by night stardust spirals
  // into a sheer nebula wisp, shimmers briefly, then drifts apart and fades.
  function puff(x, y, now) {
    if (lit(x, y) > 0.5) {
      var form = billow(150 + 40 * Math.random(), CLOUDS[puffs.length % 3 + 2][0]);
      form.dots.forEach(function (d) {
        var a = 6.28 * Math.random(), far = 26 + 90 * Math.random();
        d.dx = far * Math.cos(a);
        d.dy = 0.7 * far * Math.sin(a);
      });
      puffs.push({ form: form, x: x - 0.5 * form.w, y: y - 0.68 * form.h, at: now, night: false });
    } else {
      var seed = WISPS[puffs.length % WISPS.length][0] + Math.floor(Math.random() * 97);
      var wisp = nebula(160 + 45 * Math.random(), seed);
      wisp.dots.forEach(function (d) {
        var a = 6.28 * Math.random(), far = 22 + 78 * Math.random();
        d.dx = far * Math.cos(a);
        d.dy = 0.55 * far * Math.sin(a);
        d.phase = 6.28 * Math.random();
      });
      puffs.push({ form: wisp, x: x - 0.5 * wisp.w, y: y - 0.5 * wisp.h, at: now, night: true });
    }
    if (puffs.length > 3) puffs.shift();
  }

  function vapour(p, now, still) {
    var t = still ? 1.4 : now - p.at;
    if (now - p.at > (still ? 1.6 : 5.2)) return false;
    if (!p.night) {
      var day = lit(p.x + 0.5 * p.form.w, p.y + 0.6 * p.form.h), gone = Math.max(0, (t - 2.6) / 2.6);
      var away = 14 * Math.pow(Math.max(0, t - 2.2), 1.5);
      p.form.dots.forEach(function (d) {
        var come = Math.min(1, (t - 0.4 * d.rank) / 0.9);
        if (come <= 0 || d.rank > 1 - gone) return;
        var loose = Math.pow(1 - come, 3), c = Math.cos(1.3 * loose), s = Math.sin(1.3 * loose);
        pen.globalAlpha = 0.58 * Math.min(1, 2.5 * come, 6 * (1 - gone - d.rank)) * day;
        pen.fillStyle = d.warm ? RUST : GRAPHITE;
        pen.fillRect(p.x + d.x + away + loose * (c * d.dx - s * d.dy), p.y + d.y - 0.2 * away + loose * (s * d.dx + c * d.dy), 1.15, 1.15);
      });
      return true;
    }
    var night = 1 - lit(p.x + 0.5 * p.form.w, p.y + 0.5 * p.form.h);
    if (night <= 0.005) return true;
    var gone = Math.max(0, (t - 2.6) / 2.6);
    var disperse = Math.pow(Math.max(0, t - 2.3), 1.45);
    var driftX = 8 * disperse;
    p.form.dots.forEach(function (d) {
      var come = Math.min(1, (t - 0.35 * d.rank) / 0.85);
      if (come <= 0 || d.rank > 1 - gone) return;
      var loose = Math.pow(1 - come, 3), spin = 1.8 * loose;
      var c = Math.cos(spin), s = Math.sin(spin);
      var out = 0.16 * disperse;
      var px = p.x + d.x + driftX + loose * (c * d.dx - s * d.dy) + out * d.dx;
      var py = p.y + d.y - 0.15 * driftX + loose * (s * d.dx + c * d.dy) + out * d.dy;
      var shimmer = still ? 1 : 0.78 + 0.22 * Math.sin(t * 4.5 + d.phase);
      var alpha = Math.min(1, 2.4 * come, 5.5 * (1 - gone - d.rank)) * (0.55 + 0.45 * d.core) * shimmer * night;
      pen.fillStyle = NEBULA_COLORS[d.tone];
      if (d.spark) {
        pen.globalAlpha = 0.2 * alpha;
        pen.beginPath();
        pen.arc(px, py, 1.15 * d.size, 0, 2 * Math.PI);
        pen.fill();
        pen.globalAlpha = 0.68 * alpha;
        pen.beginPath();
        pen.arc(px, py, 0.52 * d.size, 0, 2 * Math.PI);
        pen.fill();
      } else {
        pen.globalAlpha = 0.56 * alpha;
        pen.fillRect(px, py, d.size, d.size);
      }
    });
    return true;
  }

  // Day's shooting star: a few birds in loose formation, each trailing the leader along one path.
  function flock(start, x, y, dx, dy, count, rising) {
    var birds = [];
    for (var i = 0; i < count; i++) {
      var row = Math.ceil(i / 2);
      birds.push({
        lag: row * (20 + 14 * Math.random()) / Math.hypot(dx, dy),
        off: (i % 2 ? 1 : -1) * row * (4 + 5 * Math.random()),
        size: 5.4 + 1.8 * Math.random(),
        phase: 6.28 * Math.random(),
        rate: 14 + 4 * Math.random()
      });
    }
    flocks.push({
      start: start, x: x, y: y, dx: dx, dy: dy, birds: birds, rising: rising, view: view, fade: 1,
      duration: rising ? 5.2 : 8.5 + Math.random() * 1.5, sway: 6.28 * Math.random()
    });
  }

  function course(f, u) {
    if (!f.rising) return { x: f.x + u * f.dx, y: f.y + u * f.dy + 5 * Math.sin(u * 4.4 + f.sway) };
    u = Math.pow(Math.max(0, u), 1.3);
    return { x: f.x + u * f.dx, y: f.y + f.dy * (1 - (1 - u) * (1 - u)) };
  }

  // One bird is two curved strokes. The wings beat for a while, then are held out in a glide.
  function bird(x, y, size, dir, tilt, phase, glide) {
    var lift = 0.24 + 0.5 * Math.sin(phase) * (1 - glide);
    var bend = 0.3 * Math.cos(phase) * (1 - glide);
    pen.save();
    pen.translate(x, y);
    pen.rotate(tilt);
    pen.beginPath();
    for (var side = -1; side <= 1; side += 2) {
      var far = side === dir;
      var span = size * (far ? 0.72 : 1), a = lift + (far ? 0.18 : 0);
      pen.moveTo(0, 0);
      pen.quadraticCurveTo(side * span * 0.6 * Math.cos(a + 0.5), -span * 0.6 * Math.sin(a + 0.5),
        side * span * Math.cos(a - 0.22 - bend), -span * Math.sin(a - 0.22 - bend));
    }
    pen.stroke();
    pen.restore();
  }

  function flight(f, now) {
    var t = (now - f.start) / f.duration, dir = f.dx < 0 ? -1 : 1, aloft = false;
    if (f.view !== view) f.fade -= 0.07;
    if (f.fade <= 0) return false;
    f.birds.forEach(function (b) {
      var u = t - b.lag;
      if (u >= 1) return;
      aloft = true;
      if (u <= 0) return;
      var at = course(f, u), next = course(f, u + 0.01);
      var x = at.x, y = at.y + b.off + 1.6 * Math.sin(now * 1.3 + b.phase);
      var opacity = Math.min(1, u * (f.rising ? 16 : 7), (1 - u) * 4.5) * f.fade * lit(x, y);
      if (opacity <= 0) return;
      var rest = 0.5 + 0.5 * Math.sin(now * 0.8 + b.phase * 3);
      var glide = f.rising && u < 0.5 ? 0 : Math.max(0, Math.min(1, (rest - 0.5) / 0.3));
      pen.globalAlpha = 0.78 * opacity;
      bird(x, y, b.size * (1 - (f.rising ? 0.42 : 0.22) * u), dir,
        0.7 * Math.atan2(next.y - at.y, Math.abs(next.x - at.x)) * dir, now * b.rate + b.phase,
        glide * glide * (3 - 2 * glide));
    });
    return aloft;
  }

  // The sun's company: a fan of fine rays that turns slowly above the skyline, in a halo of dots.
  // Returns whether the sun's picture was there to draw them around.
  function shine(now, still, wish) {
    var city = layers.filter(function (l) { return l.late; })[0];
    var box = !live && city.img.getBoundingClientRect();
    var ready = shown(city) && (live ? city.tex && city.rect[3] : box.height);
    var up = ready && (!live || still || city.t > 1.1) ? 1 : 0;
    if (up) {
      var spot = live ? sunSpot() : { x: box.left + box.width * city.late[0], y: box.top + box.height * city.late[1] };
      sun.x = spot.x;
      sun.y = spot.y;
      sun.r = 0.7 * city.late[2] * (live ? city.rect[3] / dpr : box.height);
    }
    var held = up && moon.matches(':hover, :focus-visible') ? 1 : 0;
    sun.up = still ? up : sun.up + (up - sun.up) * (up ? 0.045 : 0.2);
    sun.held = still ? 0 : sun.held + (held - sun.held) * 0.12;
    var grow = sun.up * lit(sun.x, sun.y);
    if (grow < 0.004) return ready;
    grow = grow * grow * (3 - 2 * grow);
    var x = sun.x, y = sun.y, R = sun.r, turn = still ? 0 : now * 0.03;
    // The halo is stippled: fine dots, crowded by the disc and thinning outwards.
    for (var n = 0; n < 460; n++) {
      var k = n * 0.7548777 % 1, a = n * 3.5804116 - 0.6 * turn;
      var above = Math.min(1, Math.max(0, 0.2 - 2.2 * Math.sin(a))) * (1 - k);
      if (above <= 0) continue;
      var r = R * (1.36 + 4.6 * Math.pow(k, 1.3)) * (0.6 + 0.4 * grow);
      dot(x + r * Math.cos(a), y + r * Math.sin(a), 0.45 + 0.2 * (n % 3), 0.7 * grow * above, GOLD);
    }
    var burst = wish < 2 ? (still ? 0.3 : wish / 2) : -1;
    var surge = burst < 0 ? 0 : still ? 1 : Math.sin(burst * Math.PI) ** 2;
    pen.lineWidth = 0.8;
    pen.lineCap = 'round';
    for (var i = 0; i < 28; i++) {
      var angle = turn + i * Math.PI / 14, c = Math.cos(angle), s = Math.sin(angle);
      var fan = Math.min(1, Math.max(0, -0.04 - 2.4 * s)) * grow;
      if (fan <= 0) continue;
      var breath = 1 + 0.08 * Math.sin((still ? 0 : now) * 0.7 + i * 2.4) + 0.14 * sun.held + 0.4 * surge;
      var from = R * 1.5, to = from + R * (i % 2 ? 1.1 : 2.25) * breath * grow;
      pen.strokeStyle = i % 2 ? GOLD : RUST;
      stroke(x, y, c, s, from, to, (i % 2 ? 0.72 : 0.85) * fan);
      if (i % 2) dot(x + c * (to + R * 0.42), y + s * (to + R * 0.42), 0.7, 0.6 * fan, GOLD);
      else {
        stroke(x, y, c, s, to + R * 0.36, to + R * 0.8, 0.44 * fan);
        stroke(x, y, c, s, to + R * 1.12, to + R * 1.4, 0.28 * fan);
        stroke(x, y, c, s, to + R * 1.7, to + R * 1.84, 0.16 * fan);
      }
      if (burst < 0) continue;
      var out = R * (4.2 + 5.3 * (1 - (1 - burst) * (1 - burst)));
      stroke(x, y, c, s, out, out + R * 0.85 * (1 - burst), 0.6 * (1 - burst) * fan);
    }
    pen.lineCap = 'butt';
    return ready;
  }

  // Day's glint is ruled in ink: a burst of fine ticks, or dashes laid along the shore.
  function spark(x, y, reach, strength, shoreline) {
    pen.strokeStyle = GRAPHITE;
    pen.lineWidth = 0.8;
    pen.lineCap = 'round';
    if (shoreline) {
      for (var row = 0; row < 3; row++) {
        var half = 2.4 * reach * (1 - 0.32 * row);
        pen.setLineDash([1 + 5 * (2 - row), 5]);
        stroke(x, y + 4 * row, 1, 0, -half, half, 0.8 * strength * (1 - 0.25 * row));
      }
      pen.setLineDash([]);
    } else {
      for (var i = 0; i < 12; i++) {
        var a = i * Math.PI / 6 + 0.26;
        stroke(x, y, Math.cos(a), Math.sin(a), reach * 0.12, reach * (i % 2 ? 0.24 : 0.38), 0.85 * strength);
      }
    }
    pen.lineCap = 'butt';
  }

  var lastSky = 0, skyFrame = 0;

  function glint(layer, strength, shoreline) {
    var rect = layer.rect, spot = shoreline ? layer.origin : layer.late || layer.origin;
    var x = (rect[0] + rect[2] * spot[0]) / dpr;
    var y = (height - rect[1] - rect[3] * (1 - spot[1])) / dpr;
    var reach = (layer.late ? Math.min(85, rect[3] / dpr * 0.2) : Math.min(125, rect[2] / dpr * 0.6)) * strength;
    var day = lit(x, y);
    // The sun needs no glint of its own: its rays grow in at that moment.
    if (day > 0 && (shoreline || !layer.late)) spark(x, y, reach, strength * day, shoreline);
    strength *= 1 - day;
    if (strength <= 0) return;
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
    var ready = shine(now, still, wish) || view !== 'home';
    ready = drift(now, still, w, h, scale, text, top) && ready;
    puffs = puffs.filter(function (p) { return vapour(p, now, still); });
    pen.globalAlpha = 1;
    // A still sky is drawn again once its pictures have been placed.
    if (ready) sun.tries = 0;
    else if (still && sun.tries++ < 30) setTimeout(wakeSky, 200);
    var count = Math.min(stars.length, Math.ceil(w * h / 5300));
    for (var i = 0; i < count; i++) {
      var star = stars[i];
      var x = w * star.x, y = h * star.y;
      // Daylight hides the stars.
      var day = lit(x, y);
      if (day >= 1) continue;
      var quiet = x > text.left - 8 && x < text.right + 8 && y > top && y < text.bottom;
      var twinkle = 0.5 + 0.5 * Math.sin((still ? 0 : now) * (0.65 + star.depth) + star.phase);
      var opacity = (0.11 + twinkle * 0.4 * star.depth) * (quiet ? 0.16 : 1);
      var accent = still && !quiet && star.depth > 0.90 && twinkle > 0.68;
      point(x, y, accent ? 1.65 : 0.45 + star.depth * 0.58, opacity * (1 - day));
    }
    if (age < 1.9 && view === 'home') {
      var r = portrait.getBoundingClientRect();
      var path = [[0.1,0.53],[0.29,0.26],[0.55,0.12],[0.78,0.32],[0.71,0.52],[0.46,0.46],[0.29,0.26]];
      var alpha = still ? 1 : Math.max(0, Math.min(1, (age - 0.12) * 3, (1.65 - age) * 3));
      connect(path.map(function (p) { return { x: r.left + r.width * p[0], y: r.top + r.height * p[1] }; }), alpha);
    }
    if (wish < 2 && view === 'home') {
      var box = moon.getBoundingClientRect();
      var mx = box.left + box.width / 2, my = box.top + box.height / 2;
      point(mx, my, 5, (still ? 1 : Math.sin(wish * 1.57) ** 2) * (1 - lit(mx, my)));
    }
    if (!still && now >= nextMeteor && w > 960) {
      var dir = view === 'projects' ? 1 : -1;
      if (daylight() < 0.5) {
        meteor(now, w * (0.5 - dir * 0.12), h * (0.04 + 0.1 * Math.random()), dir * w * 0.38, h * 0.16);
        nextMeteor = now + 9 + Math.random() * 13;
      } else {
        // Birds keep above the text and take longer to cross, so the wait is counted from
        // when they have gone.
        var level = Math.min(h * 0.16, text.top - 16) * (0.72 + 0.28 * Math.random());
        if (level > 40) flock(now, w * (0.5 - dir * 0.3), level, dir * w * 0.45, -0.4 * level, 3 + Math.floor(3 * Math.random()), false);
        nextMeteor = now + 19 + Math.random() * 13;
      }
    }
    meteors = meteors.filter(function (m) { return trail(m, now); });
    if (flocks.length) {
      pen.strokeStyle = GRAPHITE;
      pen.lineWidth = 0.95;
      pen.lineCap = pen.lineJoin = 'round';
      flocks = flocks.filter(function (f) { return flight(f, now); });
      pen.lineCap = 'butt';
      pen.lineJoin = 'miter';
    }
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
    if (root.dataset.theme === 'light' && (reduced.matches || !live)) {
      var box = portrait.getBoundingClientRect();
      puff(box.left + box.width / 2, box.top + box.height / 2, portraitAt);
    }
    chime('portrait');
    revealSky(1900);
  });
  moon.addEventListener('click', function () {
    var now = performance.now() / 1000;
    if (now - wishAt < 2) return;
    wishAt = now;
    chime('moon');
    if (!reduced.matches && daylight() < 0.5) {
      for (var i = 0; i < 10; i++) {
        meteor(now + i * 0.19, innerWidth * (0.2 + Math.random()), innerHeight * Math.random() * 0.38,
          -innerWidth * (0.25 + Math.random() * 0.38), innerHeight * (0.13 + Math.random() * 0.22));
      }
    } else if (!reduced.matches && sun.up > 0.5 && flocks.length < 2) {
      // By day the sun flares, and birds rise from the ridge beside it.
      flock(now + 0.25, sun.x + sun.r, sun.y, innerWidth * 0.34, -innerHeight * 0.2, 5, true);
    }
    revealSky(2000);
  });
  function nameActions() {
    var day = root.dataset.theme === 'light';
    moon.setAttribute('aria-label', day ? 'Greet the sun' : 'Wish on the moon');
    var effect = reduced.matches || root.classList.contains('art-still') ? 'Show a cloud over' : 'Scatter';
    portrait.setAttribute('aria-label', day ? effect + ' Hanqiu’s portrait' : 'Turn Hanqiu’s portrait into a constellation');
  }
  window.addEventListener('themechange', nameActions);
  nameActions();
  window.addEventListener('click', function (e) {
    if (e.target.closest(foreground) || !getSelection().isCollapsed) return;
    puff(e.clientX, e.clientY, performance.now() / 1000);
    chime('sky');
    revealSky(1600);
  });
  window.addEventListener('resize', wakeSky);
  window.addEventListener('scroll', function () { if (reduced.matches) wakeSky(); }, { passive: true });
  reduced.addEventListener('change', function () {
    nameActions();
    if (reduced.matches) {
      shift.from = shift.goal;
      root.classList.remove('shifting');
      root.classList.add('settled');
      if (swap) showView();
    }
    meteors = [];
    flocks = [];
    puffs = [];
    portraitAt = wishAt = -10;
    wakeSky();
  });
  wakeSky();

  window.addEventListener('resize', function () {
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    measure();
    wake();
  });
  var gl = canvas && layers.length && canvas.getContext('webgl2', { antialias: false, alpha: false });
  function stills() {
    live = false;
    prog = null;
    shift.from = shift.goal;
    root.classList.remove('art-live', 'shifting');
    if (canvas) canvas.classList.remove('is-live');
    root.classList.add('art-still');
    nameActions();
    layers.forEach(function (layer) { fetchArt(layer, arrived); });
    wakeSky();
  }
  if (!gl || !store.ink) return stills();

  var TILE = 4;
  var END = 1.8;
  var MORPH = 2.2;
  var BASE = [0.110, 0.114, 0.125];

  // Shared by every shader: how far day has come at each place, and the bare ground there.
  // u_front holds the sun (x, y), its distance to the farthest corner, and how far the edge of
  // day has run in that unit: 0 at night, past 2 once day is everywhere.
  var DAY = [
    'uniform vec4 u_front;',
    'const vec3 NIGHT = vec3(0.110, 0.114, 0.125);',
    'const vec3 PAPER = vec3(0.9137, 0.9059, 0.8863);',
    'float dayAt(vec2 xy) {',
    '  return clamp((u_front.w - length(xy - u_front.xy) / u_front.z) / 0.3, 0.0, 1.0);',
    '}',
    // Keep the light/dark boundary one pixel wide so the warm glow never washes out a word.
    'vec3 ground(float d) {',
    '  float edge = 0.5 / (0.3 * u_front.z);',
    '  vec3 c = mix(NIGHT, PAPER, smoothstep(0.49 - edge, 0.49 + edge, d));',
    '  float rim = exp(-pow((d - 0.485) / 0.065, 2.0)) + 0.25 * exp(-pow((d - 0.40) / 0.16, 2.0));',
    '  return mix(c, vec3(0.95, 0.62, 0.36), 0.24 * min(1.0, rim));',
    '}'
  ].join('\n');

  // The night colours as inks. Black is bare paper in the open and deep shadow on the solid
  // parts of a picture (m), blue is graphite, cream a pale warm wash, and gold is kept for
  // trim and for the sun.
  var INK = [
    'uniform float u_pass;',
    'uniform sampler2D u_mask;',
    'const vec3 DEEP = vec3(0.098, 0.112, 0.150);',
    'const vec3 COOL = vec3(0.300, 0.340, 0.420);',
    'const vec3 WASH = vec3(0.905, 0.835, 0.715);',
    'const vec3 AMBER = vec3(0.800, 0.500, 0.200);',
    'const vec3 SUN = vec3(0.890, 0.450, 0.170);',
    'vec3 inked(vec3 c, float m, float sun) {',
    '  float v = max(c.r, max(c.g, c.b));',
    '  float warm = (c.r - c.b) / max(v, 0.001);',
    '  vec3 wash = mix(WASH, SUN, 0.42 * sun);',
    '  vec3 gold = u_scene == 1 ? mix(COOL, SUN, sun) : u_scene == 2 ? wash : AMBER;',
    '  vec3 hue = mix(COOL, wash, smoothstep(-0.30, 0.12, warm));',
    '  hue = mix(hue, gold, smoothstep(0.42, 0.66, warm));',
    '  return mix(mix(PAPER, DEEP, m), hue, smoothstep(0.03, 0.74, v));',
    '}',

    // The small fire the hand holds by day, at a place in the planet's disc: its ink, and how
    // much of it is there. It leans and wavers more toward its tip. Its cream is the colour of
    // the sun, pale where the marks are thickest, and its blue a rust rim that thins away.
    'uniform sampler2D u_flame;',
    'uniform float u_fire;',
    'vec4 fire(vec2 e, float bias) {',
    '  vec2 f = vec2(0.5 + e.x / 1.452, 0.287 + (e.y + 0.6) * 0.408);',
    '  float up = clamp((f.y - 0.29) / 0.5, 0.0, 1.0);',
    '  f.x += (0.034 * sin(2.3 * u_time + 5.0 * f.y) + 0.018 * sin(5.3 * u_time + 9.0 * f.y + 1.3)) * up * up;',
    '  f.y = 0.287 + (f.y - 0.287) / (1.0 + 0.045 * sin(3.7 * u_time) + 0.025 * sin(7.9 * u_time + 2.0));',
    '  if (f.x < 0.0 || f.x > 1.0 || f.y < 0.0 || f.y > 1.0) return vec4(0.0);',
    '  float lod = max(0.0, log2(float(textureSize(u_flame, 0).y) / (2.45 * u_spin.z * u_rect.w)) + bias);',
    '  vec3 c = textureLod(u_flame, f, lod).rgb;',
    '  vec3 near = textureLod(u_flame, f, max(lod, 1.0) + 2.5).rgb;',
    '  float v = max(c.r, max(c.g, c.b));',
    '  float heat = max(near.r, max(near.g, near.b));',
    '  float cool = smoothstep(0.10, -0.25, (c.r - c.b) / max(v, 0.001));',
    '  vec3 ink = mix(SUN, vec3(0.914, 0.800, 0.520), smoothstep(0.55, 0.90, heat));',
    '  ink = mix(ink, vec3(0.640, 0.250, 0.110), cool);',
    '  return vec4(ink, min(1.0, 1.3 * v) * mix(1.0, smoothstep(0.10, 0.30, heat), cool));',
    '}',
    // Where the planet, its ring and its dust are cleared away for the fire: m is the shade of
    // the picture there, which only the hand has this far out.
    'float cleared(float r, float m) {',
    '  return max(1.0 - smoothstep(0.72, 0.82, r), (1.0 - m) * (1.0 - smoothstep(1.6, 1.8, r)));',
    '}'
  ].join('\n');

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
    'uniform mediump int u_scene;',
    ART,
    DAY,
    INK,
    'flat out vec2 v_uv;',
    'flat out vec2 v_center;',
    'flat out vec3 v_dot;',
    'flat out float v_form;',
    'flat out float v_star;',
    'flat out float v_wet;',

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
    '  float span = log2(max(tex.x / u_grid.x, tex.y / u_grid.y));',
    '  vec3 avg = art(uv, span);',
    '  float lum = max(avg.r, max(avg.g, avg.b));',
    '  float rim = u_spin.z > 0.0 ? length(toDisc(uv)) : 9.0;',

    // Empty sky: a few of its tiles (u_stars is the share) hold a star, fewer toward the top
    // and the sides of the picture. The rest are skipped.
    // By day there are no stars, and the black of a solid part is drawn as shadow.
    '  bool day = u_pass > 0.5;',
    '  float solid = day ? textureLod(u_mask, uv, span).r * (u_scene == 2 ? 0.3 : 1.0) : 0.0;',
    '  float any = day ? textureLod(u_mask, uv, span + 1.0).r : 0.0;',
    '  vec4 sky = vec4(0.0);',
    '  if (any < 0.004 && rim > 1.05 && (lum < 0.012 || (day && u_scene != 0 && uv.y > u_origin.y && length((uv - u_late.xy) * u_rect.zw) > u_late.z * u_rect.w))) {',
    '    if (day) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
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

    // The edge of day loosens each tile as it passes and carries it a little way from the sun.
    // Each side of the edge has its own pass, so a tile on the other side is skipped.
    '  float stir = 0.0;',
    '  if (u_front.w > 0.0 && u_front.w < 2.0) {',
    '    float d = dayAt(pos);',
    '    if (day ? d < 0.47 : d > 0.50) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }',
    '    stir = sin(3.14159 * d);',
    '    stir *= stir;',
    '    vec2 ray = pos - u_front.xy;',
    '    pos += ray / max(length(ray), 1.0) * stir * u_dpr * 7.0 * (0.4 + k.y);',
    '  }',

    // A few tiles of the fire come loose as sparks, rise and go out.
    '  float spark = -1.0;',
    '  vec4 lick = day && u_fire > 0.0 && u_spin2.z > 0.0 && rim < 1.8 ? fire(toDisc(uv), 1.0) : vec4(0.0);',
    '  vec2 over = toDisc(uv) - vec2(-0.04, 0.42);',
    '  if (u_fire > 0.0 && day && u_spin2.z > 0.0 && abs(over.x) < 0.22 && abs(over.y) < 0.30 && lick.a < 0.12 && k.w < 0.05 && u_time > 0.0 && pop >= 1.0) {',
    '    spark = fract(u_time * (0.16 + 0.18 * k.x) + h.x);',
    '    pos += vec2(0.08 * spark * sin(7.0 * spark + 6.28 * h.z), spark * (0.25 + 0.45 * h.y)) * u_spin.z * u_rect.w;',
    '    lick = vec4(mix(SUN, vec3(0.640, 0.250, 0.110), spark), 1.0);',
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
    '  float loose = max(max(smoothstep(0.4, 2.0, length(push) / u_dpr), lifted), max(stir, step(0.0, spark)));',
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
    '  v_wet = 0.0;',
    // By day a loose tile is a dot of its ink. Those of the visor take the colours of its sun.
    '  if (day) {',
    '    float sun = u_scene == 1 ? 1.0 - smoothstep(0.6, 0.95, length((uv - u_late.xy) * u_rect.zw) / (u_late.z * u_rect.w)) : 0.0;',
    '    v_dot = inked(mix(avg / lum * min(1.0, lum * 1.5), other, carried), solid * (1.0 - carried), sun);',
    '    if (rim < 1.0 && u_spin2.z <= 0.0) v_dot = mix(v_dot, mix(DEEP, AMBER, exp(-5.0 * rim * rim)), 1.0 - carried);',
    '    if (u_spin2.z > 0.0 && rim < 1.8) v_dot = mix(mix(v_dot, PAPER, cleared(rim, min(solid, any)) * (1.0 - carried)), lick.rgb, lick.a * (1.0 - carried));',
    '    v_wet = min(1.0, 1.15 * vis * blink * lit) * (spark < 0.0 ? 1.0 : smoothstep(0.0, 0.2, spark) * (1.0 - spark) * (1.0 - spark));',
    '  }',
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
    'uniform vec2 u_origin;',
    'uniform vec4 u_late;',
    ART,
    DAY,
    INK,
    'flat in vec2 v_uv;',
    'flat in vec2 v_center;',
    'flat in vec3 v_dot;',
    'flat in float v_form;',
    'flat in float v_star;',
    'flat in float v_wet;',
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

    // By day the visor holds a sun in place of the galaxy: a pale heart, a ring of tapering
    // rays and a stippled glow, turning with the disc. e is the place in the disc, r its length.
    'vec3 visor(vec3 ink, vec2 e, float r) {',
    '  float c = cos(u_spin2.y), s = sin(u_spin2.y);',
    '  vec2 t = vec2(c * e.x + s * e.y, c * e.y - s * e.x);',
    '  float px = 1.0 / (u_spin.z * u_rect.w);',
    '  float breath = 0.5 + 0.5 * sin(0.9 * u_time);',
    '  float edge = smoothstep(1.0, 0.8, r);',
    '  ink = mix(ink, vec3(0.40, 0.17, 0.08), 0.7 * exp(-9.0 * r * r));',
    '  vec2 g = t * 26.0;',
    '  vec2 id = floor(g);',
    '  vec2 jit = vec2(grain(id), grain(id + 31.7));',
    '  float glow = exp(-pow(r / (0.46 + 0.03 * breath), 2.0));',
    '  float speck = smoothstep(0.02, -0.14, length(fract(g) - 0.5 - 0.5 * (jit - 0.5)) - 0.52 * sqrt(glow) * (0.45 + 0.55 * jit.y));',
    '  ink = mix(ink, mix(vec3(0.72, 0.33, 0.12), vec3(0.93, 0.66, 0.28), glow), speck * edge * step(0.06, glow));',
    '  float a = atan(t.y, t.x) * 3.8197;',
    '  float spoke = floor(a + 0.5);',
    '  float tip = mix(0.54, 0.80, mod(spoke, 2.0)) + 0.025 * breath;',
    '  float wide = 0.30 * clamp((tip - r) / (tip - 0.29), 0.0, 1.0);',
    '  float soft = 3.8197 * px / max(r, 0.05);',
    '  float beam = smoothstep(wide, wide - soft, abs(a - spoke)) * smoothstep(0.29 - px, 0.29 + px, r) * step(r, tip);',
    '  ink = mix(ink, vec3(0.93, 0.68, 0.30), beam * edge);',
    '  float heart = smoothstep(0.215 + px, 0.215 - px, r);',
    '  return mix(ink, mix(vec3(0.914, 0.880, 0.760), vec3(0.914, 0.800, 0.560), smoothstep(0.08, 0.215, r)), heart);',
    '}',

    // The landscapes by day, in their 1600 by 538 coordinates. The sun glitters on the water
    // below it. The rover's lamp is a small ember, and the rover throws a long soft shadow.
    'vec3 daylit(vec3 ink, vec3 piece, vec2 p, float m) {',
    '  vec2 xy = vec2(p.x, 1.0 - p.y) * vec2(1600.0, 538.0);',
    '  if (u_scene == 2) {',
    '    float r = length(xy - vec2(832.0, 374.0));',
    '    float breath = 0.5 + 0.5 * sin(1.38 * u_time + 0.45);',
    '    float along = max(0.0, xy.x - 826.0) / 70.0;',
    '    float fall = exp(-along * along - pow((xy.y - 395.8) / 2.0, 2.0)) * smoothstep(806.0, 814.0, xy.x);',
    '    ink *= mix(vec3(1.0), vec3(0.50, 0.53, 0.62), 0.85 * fall);',
    '    ink = mix(ink, SUN, 0.22 * (0.6 + 0.4 * breath) * (1.0 - smoothstep(3.0, 9.0, r)));',
    '    return mix(ink, SUN, (0.7 + 0.3 * breath) * (1.0 - smoothstep(2.4, 3.8, r)));',
    '  }',
    '  float v = smoothstep(0.03, 0.74, max(piece.r, max(piece.g, piece.b)));',
    '  float depth = (u_origin.y - p.y) / u_origin.y;',
    '  if (depth <= 0.0) return ink;',
    '  float lane = exp(-pow((p.x - u_late.x) * u_rect.z / (u_late.z * u_rect.w * (0.5 + 9.0 * depth)), 2.0));',
    '  vec2 cellAt = floor(xy / vec2(9.0, 4.0));',
    '  float seed = grain(cellAt);',
    '  float spark = step(0.35, seed) * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(6.28 * seed + u_time * (0.9 + 1.6 * seed)), 2.0));',
    '  return mix(ink, mix(mix(PAPER, DEEP, m), SUN, v), lane * spark * smoothstep(0.0, 0.03, depth));',
    '}',

    'void main() {',
    '  vec2 off = (gl_FragCoord.xy - v_center) / u_rect.zw;',
    '  vec2 p = v_uv + off;',
    '  vec3 piece = art(p, u_lod);',
    '  float d = u_front.w > 0.0 ? dayAt(gl_FragCoord.xy) : 0.0;',

    // Lone specks in the dark are stars: each brightens and dims at its own pace.
    '  vec3 sky = textureLod(u_art, p, 5.0).rgb;',
    '  float lone = 1.0 - smoothstep(0.025, 0.09, max(sky.r, max(sky.g, sky.b)));',
    '  vec2 q = p * vec2(textureSize(u_art, 0));',
    '  float beat = 0.5 + 0.5 * sin(u_time * (0.7 + 1.5 * drift(q / 90.0 + 7.0)) + 30.0 * drift(q / 60.0));',

    // The day side of the picture, as ink that darkens the paper.
    '  if (u_pass > 0.5) {',
    '    vec2 shade = textureLod(u_mask, p, u_lod - 1.0).rg;',
    '    float m = shade.r;',
    '    float r = 9.0;',
    '    vec2 e = vec2(9.0);',
    '    if (u_spin.z > 0.0) { e = toDisc(p); r = length(e); }',
    '    float star = lone;',
    '    float sun = u_scene == 1 ? 1.0 - smoothstep(0.6, 0.95, length((p - u_late.xy) * u_rect.zw) / (u_late.z * u_rect.w)) : 0.0;',
    '    if (u_scene != 0) star = p.y < u_origin.y ? 0.0 : max(star, (1.0 - sun) * (1.0 - smoothstep(0.02, 0.10, textureLod(u_mask, p, u_lod + 2.0).r)));',
    '    vec4 lick = vec4(0.0);',
    '    if (u_spin2.z > 0.0) {',
    '      float flicker = 0.8 + 0.12 * sin(3.7 * u_time) + 0.08 * sin(7.9 * u_time + 2.0);',
    '      sun = 0.9 * flicker * exp(-pow(r / 1.5, 2.0));',
    '      if (r < 1.8) {',
    '        star = 0.0;',
    '        float gone = cleared(r, m);',
    '        piece *= 1.0 - gone;',
    '        m *= 1.0 - gone;',
    '        if (u_fire > 0.0) lick = fire(e, 0.0);',
    '      }',
    '    }',
    '    piece *= 1.0 - star;',
    '    bool glass = u_spin.z > 0.0 && u_spin2.z <= 0.0 && r < 1.0;',
    '    if (glass) piece *= smoothstep(0.72, 1.0, r);',
    // What is left of the galaxy's dust is only a grain in the glass.
    '    if (u_spin.z > 0.0 && u_spin2.z <= 0.0 && r < 1.8) piece *= 1.0 - 0.65 * (1.0 - smoothstep(1.4, 1.8, r)) * (1.0 - smoothstep(0.1, 0.3, max(sky.r, max(sky.g, sky.b))));',
    // A landscape thins out toward its ends: its marks break up into fewer, finer dots. The
    // rover's ridge is far off, a pale wash that lightens toward its foot under lighter
    // strokes; the ground is warm around the rover, which alone is drawn in full ink, without
    // the glow of its lamp.
    '    float haze = 1.0;',
    '    if (u_scene != 0) {',
    '      if (u_scene == 2) shade.g *= smoothstep(0.07, 0.29, p.x) * smoothstep(0.96, 0.76, p.x);',
    '      float keep = grain(floor(q / 3.0) + 3.0);',
    '      piece *= smoothstep(keep - 0.15, keep + 0.15, mix(-0.15, 1.15, shade.g));',
    '    }',
    '    if (u_scene == 2) {',
    '      vec2 xy = vec2(p.x, 1.0 - p.y) * vec2(1600.0, 538.0);',
    '      vec3 close = textureLod(u_art, p, 1.5).rgb;',
    '      vec3 wide = textureLod(u_art, p, 3.0).rgb;',
    '      float body = xy.y > 384.5 ?',
    '        step(abs(xy.x - 824.0), 17.0) * step(xy.y, 397.5) + smoothstep(700.0, 760.0, xy.x) * step(xy.x, 807.0) * step(abs(xy.y - 390.0), 3.0) :',
    '        step(abs(xy.x - 824.0), 15.0) * step(379.5, xy.y) * (1.0 - smoothstep(0.15, 0.40, max(wide.r, max(wide.g, wide.b))));',
    '      float mast = step(abs(xy.x - 831.6), 1.8) * step(376.5, xy.y) * step(xy.y, 385.0);',
    '      float rover = (1.0 - smoothstep(0.20, 0.55, max(close.r, max(close.g, close.b)))) * min(1.0, body + mast);',
    '      float far = smoothstep(0.0, 0.16, p.y - u_origin.y);',
    '      float ridge = smoothstep(386.0, 378.0, xy.y);',
    '      float ground = 0.35 * textureLod(u_mask, p, u_lod + 1.5).r;',
    '      m = mix(mix(ground, m * mix(0.10, 0.30, far), ridge) * shade.g, 1.0, rover);',
    '      haze = mix(mix(mix(0.72, 1.0, smoothstep(0.0, 0.2, u_origin.y - p.y)), mix(0.55, 0.82, far), ridge), 1.0, rover);',
    '      if (xy.y < 384.5) piece *= smoothstep(13.0, 22.0, length(xy - vec2(832.0, 374.0)));',
    '      sun = 0.4 * exp(-pow((xy.x - 832.0) / 190.0, 2.0)) * (1.0 - ridge);',
    '    }',
    '    vec3 ink = mix(PAPER, inked(piece, m, sun), haze);',
    '    if (u_scene != 0) ink = daylit(ink, piece, p, m);',
    '    if (glass) ink = visor(ink, e, r);',
    '    ink = min(ink, mix(PAPER, lick.rgb, lick.a));',
    '    vec3 blot = mix(PAPER, v_dot, smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * v_wet);',
    '    vec3 page = mix(PAPER, mix(blot, ink, v_form), u_gain);',
    '    color = vec4(mix(PAPER, page, u_front.w > 2.0 ? 1.0 : smoothstep(0.52, 0.95, d)), 1.0);',
    '    return;',
    '  }',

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
    '  if (u_front.w <= 0.0) {',
    '    color = vec4(u_base + mix(speck, piece, v_form) * u_gain, 1.0);',
    '    return;',
    '  }',
    // The night side dims toward the edge of day and is gone before the paper shows.
    '  float fade = 1.0 - smoothstep(0.0, 0.46, d);',
    '  color = vec4(fade > 0.0 ? ground(d) + mix(speck, piece, v_form) * u_gain * fade : vec3(0.0), 1.0);',
    '}'
  ].join('\n');

  // The day sky behind the pictures, drawn over the whole canvas: paper, a warm wash along the
  // horizon, and around the sun a halo that the mountains dim.
  var WHOLE = [
    '#version 300 es',
    'void main() {',
    '  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var SKY = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D u_art;',
    'uniform vec4 u_rect;',
    'uniform vec2 u_res;',
    'uniform float u_dpr;',
    'uniform float u_time;',
    // The sun: centre, radius of its disc, and how much of it is there.
    'uniform vec4 u_sun;',
    // The horizon: its height on the canvas, and how much of the wash is there.
    'uniform vec2 u_shore;',
    DAY,
    'out vec4 color;',

    'void main() {',
    '  vec2 xy = gl_FragCoord.xy;',
    '  if (u_front.w > 2.0) color = vec4(PAPER, 1.0);',
    '  else color = vec4(ground(dayAt(xy)), 1.0);',
    '  float day = u_front.w > 2.0 ? 1.0 : smoothstep(0.52, 0.95, dayAt(xy));',
    '  if (day <= 0.0) return;',
    '  float breath = 0.5 + 0.5 * sin(0.7 * u_time);',
    '  float rise = xy.y - u_shore.x;',
    '  float band = exp(-pow(rise / (u_res.y * (rise > 0.0 ? 0.20 : 0.07)), 2.0));',
    '  float aside = exp(-pow((xy.x - u_front.x) / (0.6 * u_res.x), 2.0));',
    '  color.rgb *= mix(vec3(1.0), vec3(1.0, 0.905, 0.80), 0.55 * band * aside * u_shore.y * day);',
    '  if (u_sun.w <= 0.0) return;',
    '  vec2 s = xy - u_sun.xy;',
    '  float r = length(s) / u_sun.z;',
    '  if (r > 9.0) return;',
    '  vec2 uv = (xy - u_rect.xy) / u_rect.zw;',
    '  vec3 land = textureLod(u_art, uv, 4.0).rgb;',
    '  float open = 1.0 - smoothstep(0.02, 0.08, max(land.r, max(land.g, land.b)));',
    '  color.rgb *= mix(vec3(1.0), vec3(1.0, 0.86, 0.66), (0.42 + 0.08 * breath) * exp(-r * r / 14.0) * mix(0.6, 1.0, open) * u_sun.w * day);',
    '}'
  ].join('\n');

  var NAMES = ['u_art', 'u_other', 'u_orect', 'u_ospin', 'u_otilt', 'u_morph', 'u_near', 'u_origin', 'u_late', 'u_stars',
    'u_rect', 'u_grid', 'u_res', 'u_dpr', 'u_t', 'u_time', 'u_face', 'u_seed', 'u_ptr', 'u_wave',
    'u_spin', 'u_spin2', 'u_base', 'u_gain', 'u_lod', 'u_pulse', 'u_sharp', 'u_idle', 'u_scene',
    'u_front', 'u_pass', 'u_mask', 'u_sun', 'u_shore', 'u_flame', 'u_fire'];

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('dots: ' + gl.getShaderInfoLog(s));
    return s;
  }

  var prog, loc = {};
  // The day sky is a second program, with its own places for the same uniform names.
  var air, aloc = {}, blank;

  function link(vert, frag, into) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    NAMES.forEach(function (n) { into[n] = gl.getUniformLocation(p, n); });
    return p;
  }

  function build() {
    prog = link(VERT, FRAG, loc);
    air = prog && link(WHOLE, SKY, aloc);
    if (!air) {
      prog = null;
      return false;
    }
    gl.useProgram(air);
    gl.uniform1i(aloc.u_art, 0);
    gl.useProgram(prog);
    gl.uniform3fv(loc.u_base, BASE);
    gl.uniform1i(loc.u_art, 0);
    gl.uniform1i(loc.u_other, 1);
    gl.uniform1i(loc.u_mask, 2);
    gl.uniform1i(loc.u_flame, 3);
    // Until a picture has its own, the solid parts and the fire are read from an empty texture.
    blank = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.activeTexture(gl.TEXTURE0);
    gl.clearColor(BASE[0], BASE[1], BASE[2], 1);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.bindVertexArray(gl.createVertexArray());
    return true;
  }

  function texture(img, flip) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } catch (e) {
      gl.deleteTexture(tex);
      return null;
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function upload(layer) {
    layer.tex = texture(layer.img, true);
    // The ink masks are stored bottom row first, in texture coordinates.
    if (layer.ink) layer.mask = texture(layer.ink, false);
    return layer.tex && (!layer.ink || layer.mask);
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
  // The fire that the hand holds by day is a picture of its own, drawn inside the hand's.
  var fire = { img: new Image(), name: 'flame', inflow: true, asked: false, tex: null };
  fire.img.dataset.src = 'art/flame.js';
  function kindle() {
    if (prog && upload(fire)) wake();
  }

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

  // Night is light added to the dark and day is ink taken from the paper. While the edge of
  // day is crossing the screen each side of it gets its own pass.
  function draw() {
    var still = reduced.matches;
    var day = daylight();
    if (day === shift.goal && shift.from !== shift.goal) {
      shift.from = shift.goal;
      root.classList.remove('shifting');
    }
    var sun = sunSpot();
    var reach = Math.hypot(Math.max(sun.x, innerWidth - sun.x), Math.max(sun.y, innerHeight - sun.y));
    var front = [sun.x * dpr, height - sun.y * dpr, reach * dpr, day < 1 ? 1.3 * day * day * (3 - 2 * day) : 9];
    gl.viewport(0, 0, width, height);
    if (day > 0) backdrop(front, still);
    else gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4fv(loc.u_front, front);
    if (day < 1) lay(0, still);
    if (day > 0) lay(1, still);
  }

  // The paper and its sun, drawn in place of the dark clear colour.
  function backdrop(front, still) {
    var city = layers.find(function (l) { return l.late; });
    var land = layers.filter(function (l) { return l.stars && l.tex && l.rect[2] && shown(l); })[0];
    var there = 0;
    if (city && city.tex && city.rect[2]) {
      var mate = mateOf(city);
      there = Math.max(0, Math.min(1, (city.t - 1.3) / 0.5));
      if (mate) there *= Math.max(0, 1 - 4 * (arriving(city) ? 1 - morph.p : morph.p));
    }
    gl.useProgram(air);
    gl.disable(gl.BLEND);
    gl.uniform4fv(aloc.u_front, front);
    gl.uniform2f(aloc.u_res, width, height);
    gl.uniform1f(aloc.u_dpr, dpr);
    gl.uniform1f(aloc.u_time, still ? 0 : clock);
    if (there > 0) {
      var r = city.rect, late = city.late;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, city.tex);
      gl.uniform4fv(aloc.u_rect, r);
      gl.uniform4f(aloc.u_sun, r[0] + r[2] * late[0], r[1] + r[3] * (1 - late[1]), 0.52 * late[2] * r[3], there);
    } else {
      gl.uniform4f(aloc.u_sun, 0, 0, 1, 0);
    }
    if (land) gl.uniform2f(aloc.u_shore, land.rect[1] + land.rect[3] * (1 - land.origin[1]), Math.min(1, land.t / END));
    else gl.uniform2f(aloc.u_shore, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    gl.useProgram(prog);
  }

  function lay(pass, still) {
    gl.blendEquation(pass ? gl.MIN : gl.MAX);
    gl.uniform1f(loc.u_pass, pass);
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
      if (pass) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, layer.mask);
        if (layer === hand) {
          fetchArt(fire, kindle);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, fire.tex || blank);
        }
        gl.uniform1f(loc.u_fire, layer === hand && fire.tex ? 1 : 0);
      }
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
  var waiting;

  arrived = function (layer) {
    if (!prog) return wakeSky();
    if (!upload(layer)) return stills();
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
    ptr.want = 0;
    wake();
  }

  function start() {
    if (!build()) return stills();
    root.classList.remove('art-still');
    root.classList.add('art-live');
    nameActions();
    measure();
    last = 0;
    waiting = layers.filter(shown).filter(enabled);
    if (fire.ready) kindle();
    else if (shift.goal && shown(hand) && enabled(hand)) fetchArt(fire, kindle);
    layers.forEach(function (layer) {
      if (layer.ready) arrived(layer);
      else if (shown(layer)) fetchArt(layer, arrived);
    });
  }
  start();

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
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    morph.pairs = [];
    fire.tex = null;
    layers.forEach(function (layer) { layer.tex = null; });
    stills();
  });
  canvas.addEventListener('webglcontextrestored', start);
})();
