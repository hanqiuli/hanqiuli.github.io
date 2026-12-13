(function () {
  var root = document.documentElement;
  var button = document.getElementById('theme');
  var sound = document.getElementById('sound');
  var scheme = document.querySelector('meta[name="color-scheme"]');
  var tint = document.querySelector('meta[name="theme-color"]');

  function sync() {
    var day = root.dataset.theme === 'light';
    button.setAttribute('aria-pressed', day);
    button.title = day ? 'Switch to night' : 'Switch to day';
    if (scheme) scheme.content = root.dataset.theme;
    if (tint) tint.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }

  button.addEventListener('click', function () {
    var theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = theme;
    try { localStorage.setItem('theme', theme); } catch (e) { /* private mode */ }
    sync();
    window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
  });

  function position() {
    root.classList.toggle('no-sound', !sound || sound.hidden);
  }
  document.addEventListener('DOMContentLoaded', position);
  if (sound) new MutationObserver(position).observe(sound, { attributeFilter: ['hidden'] });
  sync();
})();
