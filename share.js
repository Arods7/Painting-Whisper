(() => {
  'use strict';
  let hideTimer;
  function status(text, url) {
    let box = document.getElementById('share-status');
    if (!box) {
      box = document.createElement('div'); box.id = 'share-status'; box.className = 'share-status';
      box.setAttribute('role', 'status'); document.body.append(box);
    }
    box.replaceChildren(document.createTextNode(text));
    if (url) {
      const link = document.createElement('a'); link.href = url; link.textContent = url;
      link.dir = 'ltr'; box.append(document.createElement('br'), link);
    }
    box.hidden = false; clearTimeout(hideTimer); hideTimer = setTimeout(() => { box.hidden = true; }, 7000);
  }
  window.shareArtwork = async (art) => {
    const url = new URL(art.key.indexOf('tg_') === 0 ? 'channel.html?id=' + encodeURIComponent(art.key) : 'art/' + encodeURIComponent(art.key) + '/', document.baseURI).href;
    if (navigator.share) {
      try { await navigator.share({ title: art.fa + ' — Painting Whisper', url }); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); status('لینک تابلو کپی شد.'); }
    catch { status('لینک تابلو:', url); }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-share-key]');
    if (button) window.shareArtwork({ key: button.dataset.shareKey, fa: button.dataset.shareTitle || 'Painting Whisper' });
  });
  const storageRead = () => { try { return localStorage.getItem('pw-gallery-layout'); } catch { return null; } };
  const apply = mode => {
    document.documentElement.dataset.galleryLayout = mode;
    document.querySelectorAll('[data-gallery-layout]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.galleryLayout === mode)));
  };
  apply(storageRead() === 'double' ? 'double' : 'single');
  document.querySelectorAll('[data-gallery-layout]').forEach(button => button.addEventListener('click', () => {
    const mode = button.dataset.galleryLayout;
    try { localStorage.setItem('pw-gallery-layout', mode); } catch {}
    apply(mode);
  }));
})();
