(function () {
  var root = document.documentElement;
  var button = document.getElementById('theme');
  var sound = document.getElementById('sound');
  var scheme = document.querySelector('meta[name="color-scheme"]');
  var tint = document.querySelector('meta[name="theme-color"]');
  var system = window.matchMedia('(prefers-color-scheme: light)');

  function systemTheme() {
    return system.matches ? 'light' : 'dark';
  }

  function sync() {
    var theme = root.dataset.themeChoice || systemTheme();
    var changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    var day = theme === 'light';
    button.setAttribute('aria-pressed', day);
    button.title = day ? 'Switch to night' : 'Switch to day';
    if (scheme) scheme.content = theme;
    if (tint) tint.content = day ? '#e9e7e2' : '#1c1d20';
    if (changed) window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
  }

  function choose(theme) {
    if (theme === 'light' || theme === 'dark') root.dataset.themeChoice = theme;
    else delete root.dataset.themeChoice;
    sync();
  }

  button.addEventListener('click', function () {
    var theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    var choice = theme === systemTheme() ? null : theme;
    choose(choice);
    try {
      if (choice) localStorage.setItem('theme', choice);
      else localStorage.removeItem('theme');
    } catch (e) { /* private mode */ }
  });

  system.addEventListener('change', sync);
  window.addEventListener('storage', function (event) {
    if (event.key === 'theme' || event.key === null) choose(event.newValue);
  });

  function position() {
    root.classList.toggle('no-sound', !sound || sound.hidden);
  }
  document.addEventListener('DOMContentLoaded', position);
  if (sound) new MutationObserver(position).observe(sound, { attributeFilter: ['hidden'] });
  sync();
})();
