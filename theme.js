(() => {
  'use strict';
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  const system = matchMedia('(prefers-color-scheme: dark)');
  const apply = mode => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
    const button = document.getElementById('theme-toggle');
    if (button) {
      const label = mode === 'dark' ? 'حالت روشن' : 'حالت تیره';
      const text = button.querySelector('[data-theme-label]');
      if (text) text.textContent = label;
      else button.textContent = label;
      button.setAttribute('aria-label', label);
      button.title = label;
      button.setAttribute('aria-pressed', String(mode === 'dark'));
    }
  };
  const stored = read('pw-theme');
  apply(stored === 'light' || stored === 'dark' ? stored : system.matches ? 'dark' : 'light');
  system.addEventListener('change', e => { if (!read('pw-theme')) apply(e.matches ? 'dark' : 'light'); });
  addEventListener('storage', e => { if (e.key === 'pw-theme') apply(e.newValue || (system.matches ? 'dark' : 'light')); });
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('theme-toggle');
    toggle.onclick = () => {
      const mode = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      save('pw-theme', mode); apply(mode);
    };
    apply(document.documentElement.dataset.theme);
  });
})();
