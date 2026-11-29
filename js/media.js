// Shared helpers: rendering photos/videos, swipe gestures, full-screen gallery.

export const isVideo = (src) => /\.(mp4|mov|webm|m4v)$/i.test(src);

export function mediaEl(src, { controls = false, cls = '' } = {}) {
  let el;
  if (isVideo(src)) {
    el = document.createElement('video');
    el.src = src + (controls ? '' : '#t=0.1');
    el.playsInline = true;
    el.preload = 'metadata';
    el.muted = !controls;
    if (controls) el.controls = true;
  } else {
    el = document.createElement('img');
    el.src = src;
    el.loading = 'lazy';
    el.decoding = 'async';
    el.alt = '';
  }
  if (cls) el.className = cls;
  return el;
}

// Calls onLeft/onRight on horizontal swipes.
export function onSwipe(el, onLeft, onRight) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) (dx < 0 ? onLeft : onRight)();
  }, { passive: true });
}

// A swipeable viewer for a list of photos/videos, rendered into `host`.
export function viewer(host, media, { onChange } = {}) {
  host.innerHTML = '';
  host.classList.add('viewer');
  let i = 0;
  const stage = document.createElement('div');
  stage.className = 'viewer-stage';
  const dots = document.createElement('div');
  dots.className = 'viewer-dots';
  const prev = Object.assign(document.createElement('button'), { className: 'viewer-nav prev', innerHTML: '&#8249;', ariaLabel: 'Previous photo' });
  const next = Object.assign(document.createElement('button'), { className: 'viewer-nav next', innerHTML: '&#8250;', ariaLabel: 'Next photo' });
  host.append(stage, prev, next, dots);

  function show(n) {
    i = (n + media.length) % media.length;
    stage.querySelectorAll('video').forEach((v) => v.pause());
    stage.innerHTML = '';
    stage.append(mediaEl(media[i], { controls: true }));
    dots.innerHTML = media.length > 1
      ? media.map((m, k) => `<span class="${k === i ? 'on' : ''}${isVideo(m) ? ' vid' : ''}"></span>`).join('')
      : '';
    prev.hidden = next.hidden = media.length < 2;
    onChange && onChange(i);
  }
  prev.onclick = (e) => { e.stopPropagation(); show(i - 1); };
  next.onclick = (e) => { e.stopPropagation(); show(i + 1); };
  onSwipe(stage, () => show(i + 1), () => show(i - 1));
  show(0);
  return { show, get index() { return i; } };
}

// Full-screen gallery overlay.
export function openGallery(media, title = '') {
  const overlay = document.createElement('div');
  overlay.className = 'gallery';
  overlay.innerHTML = `<div class="gallery-bar"><span>${title}</span><button class="gallery-close" aria-label="Close">&times;</button></div><div class="gallery-body"></div>`;
  document.body.append(overlay);
  document.body.classList.add('noscroll');
  const v = viewer(overlay.querySelector('.gallery-body'), media);
  const close = () => {
    overlay.remove();
    document.body.classList.remove('noscroll');
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') v.show(v.index - 1);
    if (e.key === 'ArrowRight') v.show(v.index + 1);
  };
  document.addEventListener('keydown', onKey);
  overlay.querySelector('.gallery-close').onclick = close;
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.classList.contains('gallery-body')) close(); });
}
