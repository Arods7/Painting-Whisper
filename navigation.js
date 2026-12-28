(() => {
  'use strict';
  const head = document.querySelector('.site-head');
  const button = document.getElementById('menu-toggle');
  const nav = document.getElementById('primary-navigation');
  if (!head || !button || !nav) return;
  const compact = matchMedia('(max-width: 1024px)');
  let open = false;
  function setOpen(value, returnFocus = false) {
    open = value && compact.matches;
    head.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
    const label = open ? 'بستن منو' : 'باز کردن منو';
    button.setAttribute('aria-label', label); button.title = label;
    button.innerHTML = window.pwIcon(open ? 'x' : 'menu');
    if (returnFocus) button.focus();
  }
  const measureHeader = () => document.documentElement.style.setProperty('--site-header-height', head.getBoundingClientRect().height + 'px');
  measureHeader();
  if ('ResizeObserver' in window) new ResizeObserver(measureHeader).observe(head);
  head.classList.add('nav-ready');
  setOpen(false);
  button.addEventListener('click', () => {
    setOpen(!open);
    if (open) nav.querySelector('a')?.focus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false, true); }
  });
  document.addEventListener('click', event => { if (open && !head.contains(event.target)) setOpen(false); });
  nav.addEventListener('click', event => { if (event.target.closest('a')) setOpen(false); });
  compact.addEventListener('change', () => setOpen(false));
})();
