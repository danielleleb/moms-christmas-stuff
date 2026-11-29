import { loadCatalog, subscribe, demoMode } from './store.js';
import { contactNote } from './config.js';
import { mediaEl, isVideo, openGallery } from './media.js';
import { formatPrice } from './clean.js';

const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const LABEL = { available: 'Available', pending: 'Pending', sold: 'Sold' };

const grid = document.getElementById('grid');
const empty = document.getElementById('empty');
document.getElementById('contact').textContent = contactNote;
document.getElementById('demo').hidden = !demoMode;

let catalog = [];
let listings = {};
let filter = 'all';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function render() {
  grid.innerHTML = '';
  let shown = 0;
  for (const item of catalog) {
    const l = listings[item.id] || {};
    const status = l.status || 'available';
    if (filter !== 'all' && status !== filter) continue;
    shown++;
    const name = l.name || `Item #${item.id}`;
    const card = document.createElement('article');
    card.className = `card is-${status}`;

    const thumb = document.createElement('button');
    thumb.className = 'thumb';
    thumb.ariaLabel = `View photos of ${name}`;
    thumb.append(mediaEl(item.media[0]));
    const vids = item.media.filter(isVideo).length;
    const extra = item.media.length - 1;
    let overlay = `<span class="badge-id">#${item.id}</span>`;
    if (extra > 0) overlay += `<span class="badge-more">${vids ? PLAY : CAM}+${extra}</span>`;
    else if (vids) overlay += `<span class="badge-more">${PLAY}Video</span>`;
    if (status === 'sold') overlay += '<span class="sold-stamp">SOLD</span>';
    thumb.insertAdjacentHTML('beforeend', overlay);
    thumb.onclick = () => openGallery(item.media, `#${item.id} · ${esc(name)}`);

    const body = document.createElement('div');
    body.className = 'card-body';
    body.innerHTML = `
      <h3>${esc(name)}</h3>
      ${l.description ? `<p class="desc">${esc(l.description)}</p>` : ''}
      <div class="card-foot">
        <span class="price">${esc(formatPrice(l.price))}</span>
        <span class="status ${status}">${LABEL[status]}</span>
      </div>`;
    card.append(thumb, body);
    grid.append(card);
  }
  empty.hidden = shown > 0;
}

document.getElementById('filters').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b));
  render();
});

catalog = await loadCatalog();
render();
subscribe((data) => { listings = data; render(); });
