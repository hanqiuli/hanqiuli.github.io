(function () {
  var root = document.documentElement;
  var button = document.getElementById('theme');
  var sound = document.getElementById('sound');
  var scheme = document.querySelector('meta[name="color-scheme"]');
  var tint = document.querySelector('meta[name="theme-color"]');
  var system = window.matchMedia('(prefers-color-scheme: light)');
  var choice = null;

  function systemTheme() {
    return system.matches ? 'light' : 'dark';
  }

  function sync() {
    var theme = choice || systemTheme();
    var changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    var day = theme === 'light';
    button.setAttribute('aria-pressed', day);
    button.title = day ? 'Switch to night' : 'Switch to day';
    if (scheme) scheme.content = theme;
    if (tint) tint.content = day ? '#e9e7e2' : '#1c1d20';
    if (changed) window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
  }

  function restore() {
    try {
      var saved = localStorage.getItem('theme');
      choice = saved === 'light' || saved === 'dark' ? saved : null;
    } catch (e) { /* keep the in-memory choice */ }
    sync();
  }

  button.addEventListener('click', function () {
    var theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    choice = theme === systemTheme() ? null : theme;
    sync();
    try {
      if (choice) localStorage.setItem('theme', choice);
      else localStorage.removeItem('theme');
    } catch (e) { /* private mode */ }
  });

  system.addEventListener('change', sync);
  window.addEventListener('storage', function (event) {
    if (event.key === 'theme' || event.key === null) restore();
  });
  window.addEventListener('pageshow', function (event) {
    if (event.persisted) restore();
  });

  function position() {
    root.classList.toggle('no-sound', !sound || sound.hidden);
  }
  document.addEventListener('DOMContentLoaded', position);
  if (sound) new MutationObserver(position).observe(sound, { attributeFilter: ['hidden'] });
  // Another tab may have switched themes while this script was loading.
  restore();
})();
