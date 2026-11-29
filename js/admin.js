import { loadCatalog, subscribe, saveListing, signInAdmin, demoMode } from './store.js';
import { viewer, mediaEl, onSwipe, openGallery } from './media.js';
import { cleanName, cleanDescription, parsePrice, formatPrice } from './clean.js';

const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const STOP = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);

document.getElementById('demo').hidden = !demoMode;

// ---------- Speech ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const canSpeak = !!SR;

// Starts listening. Returns a stop() function. onDone(text) is called once.
function listen({ onInterim, onDone, onError }) {
  const rec = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = true;
  let text = '', finished = false, silence;
  const finish = () => { if (!finished) { finished = true; clearTimeout(silence); onDone(text.trim()); } };
  rec.onresult = (e) => {
    text = Array.from(e.results).map((r) => r[0].transcript).join(' ');
    onInterim(text);
    clearTimeout(silence);
    silence = setTimeout(() => rec.stop(), 1800); // stop after a pause in speech
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    finished = true;
    onError(e.error === 'not-allowed' ? 'Microphone access was blocked. Allow the microphone in your browser settings, or type instead.' : `Speech problem (${e.error}). Try again or type instead.`);
  };
  rec.onend = finish;
  rec.start();
  return () => rec.stop();
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 1800);
}

// ---------- State ----------
let catalog = [];
let listings = {};
const isComplete = (id) => { const l = listings[id]; return !!(l && l.name && l.price); };

// ---------- Setup flow ----------
const STEPS = [
  { key: 'name', label: 'Name', ask: 'What is it called?', hint: 'Just say the name, like "glass angel ornament".', clean: cleanName },
  { key: 'description', label: 'Description', ask: 'Describe it in a sentence', hint: 'Size, condition, anything a buyer should know.', clean: cleanDescription, optional: true },
  { key: 'price', label: 'Price', ask: 'How much?', hint: 'Say a price, "free", or "best offer". "Twenty dollars or best offer" works too.' },
];

const setupEl = document.getElementById('setup');
let deck = [];         // items the Set up carousel walks through
let deckMode = 'todo'; // 'todo' = only items missing a name or price, 'all' = everything
let pos = 0;           // index into deck

// Snapshot, so items finished while she works don't vanish from under her.
function buildDeck(mode) {
  deckMode = mode;
  deck = mode === 'todo' ? catalog.filter((it) => !isComplete(it.id)) : catalog.slice();
}
function switchDeck(mode) {
  buildDeck(mode);
  if (!deck.length) return renderAllDone();
  goItem(0);
}
let step = 0;          // index into STEPS
let phase = 'ask';     // ask | listening | review | typing | done
let heard = '';
let proposal = null;   // cleaned value awaiting confirmation (string, or price object)
let error = '';
let stopListening = null;

function firstIncomplete(from = 0) {
  for (let k = 0; k < deck.length; k++) {
    const i = (from + k) % deck.length;
    if (!isComplete(deck[i].id)) return i;
  }
  return -1;
}

function goItem(i) {
  if (stopListening) stopListening();
  pos = Math.max(0, Math.min(deck.length - 1, i));
  step = 0; phase = 'ask'; heard = ''; proposal = null; error = '';
  renderSetup();
  window.scrollTo({ top: 0 });
}

function renderSetup() {
  if (!catalog.length) { setupEl.innerHTML = '<p class="empty">No photos have been added yet.</p>'; return; }
  if (!deck.length) return renderAllDone();
  const item = deck[pos];
  const l = listings[item.id] || {};
  const doneCount = deck.filter((it) => isComplete(it.id)).length;
  const todoCount = catalog.filter((it) => !isComplete(it.id)).length;

  setupEl.innerHTML = `
    <div class="filters deck-filter">
      <button class="chip ${deckMode === 'todo' ? 'on' : ''}" data-deck="todo">Not done yet (${todoCount})</button>
      <button class="chip ${deckMode === 'all' ? 'on' : ''}" data-deck="all">All items (${catalog.length})</button>
    </div>
    <div class="item-nav">
      <button class="round" id="prev" aria-label="Previous item" ${pos === 0 ? 'disabled' : ''}>&#8249;</button>
      <div class="label">Item #${item.id}<small>${pos + 1} of ${deck.length} · ${doneCount} done</small></div>
      <button class="round" id="next" aria-label="Next item" ${pos === deck.length - 1 ? 'disabled' : ''}>&#8250;</button>
    </div>
    <div class="setup-cols">
      <div class="setup-media">
        <div class="photo-box" id="photos"></div>
        <p class="photo-count">${item.media.length > 1 ? `${item.media.length} photos/videos · swipe or use the arrows to see them all` : '1 photo'}</p>
        ${item.unclear ? '<div class="warn">These photos may be blurry or unclear. Consider adding a better photo.</div>' : ''}
      </div>
      <div class="setup-flow">
        <div class="steps">${STEPS.map((s, i) => `<span class="${i === step && phase !== 'done' ? 'on' : (l[s.key] ? 'done' : '')}">${s.label}</span>`).join('')}</div>
        <div class="prompt-card" id="card"></div>
      </div>
    </div>`;

  viewer($('#photos'), item.media);
  setupEl.querySelectorAll('[data-deck]').forEach((b) => { b.onclick = () => switchDeck(b.dataset.deck); });
  $('#prev').onclick = () => goItem(pos - 1);
  $('#next').onclick = () => goItem(pos + 1);
  onSwipe($('#card'), () => pos < deck.length - 1 && goItem(pos + 1), () => pos > 0 && goItem(pos - 1));
  renderCard();
}

function renderCard() {
  const card = $('#card');
  const item = deck[pos];
  const l = listings[item.id] || {};
  const s = STEPS[step];

  if (phase === 'done') {
    card.innerHTML = `
      <div class="result-label">Saved</div>
      <div class="result">${esc(l.name)}</div>
      ${l.description ? `<p>${esc(l.description)}</p>` : ''}
      <div class="result">${esc(formatPrice(l.price))}</div>
      <div class="actions">
        <button class="btn primary" id="go-next">Next item &#8250;</button>
        <button class="btn quiet" id="redo">Change this item</button>
      </div>`;
    $('#go-next').onclick = () => {
      const n = firstIncomplete(pos + 1);
      if (n !== -1) return goItem(n);
      switchDeck('todo');
    };
    $('#redo').onclick = () => { step = 0; phase = 'ask'; renderSetup(); };
    return;
  }

  const current = l[s.key];
  const currentText = s.key === 'price' ? formatPrice(current) : current;
  const header = `<h2>${s.ask}</h2><p class="hint">${s.hint}</p>`;
  const existing = currentText ? `<p class="hint">Currently: <strong>${esc(currentText)}</strong></p>` : '';

  if (phase === 'ask' || phase === 'listening') {
    const listening = phase === 'listening';
    card.innerHTML = `${header}${existing}
      ${canSpeak ? `<button class="mic ${listening ? 'listening' : ''}" id="mic" aria-label="${listening ? 'Stop' : 'Speak'}">${listening ? STOP : MIC}</button>
      <div class="heard">${listening ? (esc(heard) || 'Listening…') : (error ? '' : 'Tap the microphone and speak')}</div>` : '<p class="hint">Voice isn\'t supported in this browser. Type below (or use the microphone on your keyboard).</p>'}
      ${error ? `<div class="warn">${esc(error)}</div>` : ''}
      <div class="actions">
        <button class="btn" id="type">Type it instead</button>
        <button class="btn quiet" id="skip">Skip ${s.label.toLowerCase()} &#8250;</button>
      </div>
      ${s.key === 'price' ? '<div class="price-quick"><button class="small-btn" data-p="free">Free</button><button class="small-btn" data-p="offer">Best offer</button></div>' : ''}`;
    if (canSpeak) $('#mic').onclick = () => (listening ? stopListening && stopListening() : startListening());
    $('#type').onclick = () => { if (stopListening) stopListening(); phase = 'typing'; proposal = null; renderCard(); };
    $('#skip').onclick = skip;
    card.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { proposal = { type: b.dataset.p, amount: null, obo: false }; phase = 'review'; heard = ''; renderCard(); }; });
    if (!canSpeak && phase === 'ask') { phase = 'typing'; renderCard(); }
    return;
  }

  if (phase === 'review') {
    const shown = s.key === 'price' ? formatPrice(proposal) : proposal;
    card.innerHTML = `
      ${heard ? `<div class="heard">You said: "${esc(heard)}"</div>` : ''}
      <div class="result-label">${s.label}</div>
      <div class="result ${s.key === 'description' ? 'long' : ''}">${esc(shown)}</div>
      <div class="actions">
        <button class="btn primary" id="ok">&#10003; Looks good</button>
        <div class="actions row" style="margin:0">
          ${canSpeak ? `<button class="btn" id="again">${MIC} Try again</button>` : ''}
          <button class="btn" id="fix">&#9998; Fix it myself</button>
        </div>
        <button class="btn quiet" id="skip">Skip ${s.label.toLowerCase()} &#8250;</button>
      </div>`;
    $('#ok').onclick = () => commit(proposal);
    if ($('#again')) $('#again').onclick = () => startListening();
    $('#fix').onclick = () => { phase = 'typing'; renderCard(); };
    $('#skip').onclick = skip;
    return;
  }

  if (phase === 'typing') {
    const pre = proposal != null ? (s.key === 'price' ? formatPrice(proposal) : proposal) : (currentText || '');
    const input = s.key === 'description'
      ? `<textarea class="field" id="txt" rows="3">${esc(pre)}</textarea>`
      : `<input class="field" id="txt" value="${esc(pre)}" placeholder="${s.key === 'price' ? 'e.g. $20, free, best offer' : ''}" ${s.key === 'price' ? 'inputmode="text"' : ''}>`;
    card.innerHTML = `${header}${input}
      ${error ? `<div class="warn">${esc(error)}</div>` : ''}
      <div class="actions">
        <button class="btn primary" id="save">Save</button>
        ${canSpeak ? `<button class="btn" id="speak">${MIC} Speak instead</button>` : ''}
        <button class="btn quiet" id="skip">Skip ${s.label.toLowerCase()} &#8250;</button>
      </div>`;
    const txt = $('#txt');
    txt.focus();
    $('#save').onclick = () => {
      const v = txt.value.trim();
      if (s.key === 'price') {
        const p = parsePrice(v);
        if (!p) { error = 'Please enter a price like "$20", "free" or "best offer".'; return renderCard(); }
        return commit(p);
      }
      if (!v && !s.optional) { error = 'Please enter a name.'; return renderCard(); }
      commit(v);
    };
    if (s.key !== 'description') txt.onkeydown = (e) => { if (e.key === 'Enter') $('#save').click(); };
    if ($('#speak')) $('#speak').onclick = () => startListening();
    $('#skip').onclick = skip;
  }
}

function startListening() {
  const s = STEPS[step];
  error = ''; heard = ''; phase = 'listening';
  renderCard();
  try {
    stopListening = listen({
      onInterim: (t) => { heard = t; const h = $('.heard'); if (h) h.textContent = t; },
      onDone: (t) => {
        stopListening = null;
        if (phase !== 'listening') return;
        heard = t;
        if (!t) { phase = 'ask'; error = "I didn't catch that. Tap the microphone and try again."; return renderCard(); }
        if (s.key === 'price') {
          const p = parsePrice(t);
          if (!p) { phase = 'ask'; error = `I heard "${t}" but couldn't find a price. Try something like "fifteen dollars".`; return renderCard(); }
          proposal = p;
        } else {
          proposal = s.clean(t);
        }
        phase = 'review';
        renderCard();
      },
      onError: (msg) => { stopListening = null; phase = 'ask'; error = msg; renderCard(); },
    });
  } catch (e) {
    phase = 'ask'; error = 'Could not start the microphone. Type instead.'; renderCard();
  }
}

async function commit(value) {
  const item = deck[pos];
  const s = STEPS[step];
  const patch = { [s.key]: value };
  if (!(listings[item.id] || {}).status) patch.status = 'available';
  try {
    await saveListing(item.id, patch);
    listings[item.id] = { ...(listings[item.id] || {}), ...patch };
  } catch (e) {
    error = 'Could not save. Check your internet connection and try again.';
    return renderCard();
  }
  advance();
}

// Moves to the next step without saving; whatever is already saved stays.
function skip() {
  if (stopListening) stopListening();
  phase = 'ask';
  advance(true);
}

function advance(skipped = false) {
  error = ''; heard = ''; proposal = null;
  if (step < STEPS.length - 1) { step++; phase = 'ask'; return renderSetup(); }
  const id = deck[pos].id;
  if (isComplete(id)) { phase = 'done'; toast(skipped ? `#${id} kept as is` : `Saved #${id}`); return renderSetup(); }
  // Name or price still missing: leave it in the to-do list and move on.
  toast(`Skipped #${id}. It stays on your to-do list.`);
  for (let k = 1; k < deck.length; k++) {
    const i = (pos + k) % deck.length;
    if (!isComplete(deck[i].id)) return goItem(i);
  }
  if (pos < deck.length - 1) return goItem(pos + 1);
  switchDeck('todo');
}

function renderAllDone() {
  setupEl.innerHTML = `<div class="prompt-card done-card"><h2>All done!</h2>
    <p>Every item has a name and price. You can change anything, or mark items sold, under <strong>All items</strong>.</p>
    <div class="actions"><button class="btn primary" id="to-manage">Go to All items</button><button class="btn quiet" id="review">Review from the start</button></div></div>`;
  $('#to-manage').onclick = () => showTab('manage');
  $('#review').onclick = () => switchDeck('all');
}

// ---------- Manage list ----------
const manageEl = document.getElementById('manage');
let query = '';

function renderManage() {
  const focusSearch = document.activeElement && document.activeElement.id === 'search';
  manageEl.innerHTML = `
    <div class="manage-tools"><input class="field" id="search" placeholder="Search by number or name" value="${esc(query)}"></div>
    <div id="rows"></div>`;
  const search = $('#search');
  search.oninput = () => { query = search.value; renderRows(); };
  if (focusSearch) { search.focus(); search.setSelectionRange(query.length, query.length); }
  renderRows();
}

function renderRows() {
  const rows = $('#rows');
  if (!rows) return;
  rows.innerHTML = '';
  const q = query.trim().toLowerCase().replace(/^#/, '');
  for (const item of catalog) {
    const l = listings[item.id] || {};
    if (q && !String(item.id).startsWith(q) && !(l.name || '').toLowerCase().includes(q)) continue;
    const status = l.status || 'available';
    const row = document.createElement('div');
    row.className = 'row-item';
    const thumb = document.createElement('button');
    thumb.className = 'thumb';
    thumb.append(mediaEl(item.media[0]));
    thumb.onclick = () => openGallery(item.media, `#${item.id}`);
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = `
      <div class="title">#${item.id} · ${esc(l.name || 'Not named yet')}</div>
      <div class="sub">${esc(formatPrice(l.price) || 'No price yet')}${item.media.length > 1 ? ` · ${item.media.length} photos` : ''}${item.unclear ? ' · photos unclear' : ''}</div>
      <div class="row-controls">
        <div class="seg">${['available', 'pending', 'sold'].map((st) => `<button data-st="${st}" class="${st} ${st === status ? 'on' : ''}">${st[0].toUpperCase() + st.slice(1)}</button>`).join('')}</div>
        <button class="small-btn" data-edit>Edit</button>
      </div>`;
    meta.querySelectorAll('[data-st]').forEach((b) => {
      b.onclick = async () => {
        try {
          await saveListing(item.id, { status: b.dataset.st });
          listings[item.id] = { ...l, status: b.dataset.st };
          renderRows();
          toast(`#${item.id} marked ${b.dataset.st}`);
        } catch { toast('Could not save. Check your connection.'); }
      };
    });
    meta.querySelector('[data-edit]').onclick = () => openEditor(item);
    row.append(thumb, meta);
    rows.append(row);
  }
  if (!rows.children.length) rows.innerHTML = '<p class="empty">No matching items.</p>';
}

function openEditor(item) {
  const l = listings[item.id] || {};
  const modal = document.createElement('div');
  modal.className = 'modal';
  const field = (key, label, value, multi) => `
    <div class="field-group">
      <label for="f-${key}">${label}</label>
      <div class="field-row">
        ${multi ? `<textarea class="field" id="f-${key}" rows="3">${esc(value)}</textarea>` : `<input class="field" id="f-${key}" value="${esc(value)}">`}
        ${canSpeak ? `<button class="mini-mic" data-mic="${key}" aria-label="Speak ${label}">${MIC}</button>` : ''}
      </div>
      ${key === 'price' ? '<div class="field-help">e.g. $20, free, best offer, $15 or best offer</div>' : ''}
    </div>`;
  modal.innerHTML = `<div class="modal-card">
    <h2>Edit #${item.id}</h2>
    ${field('name', 'Name', l.name || '')}
    ${field('description', 'Description', l.description || '', true)}
    ${field('price', 'Price', formatPrice(l.price))}
    <div class="warn" id="ed-err" hidden></div>
    <div class="actions row"><button class="btn" id="ed-cancel">Cancel</button><button class="btn primary" id="ed-save">Save</button></div>
  </div>`;
  document.body.append(modal);
  const close = () => { if (stop) stop(); modal.remove(); };
  let stop = null;
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  $('#ed-cancel', modal).onclick = close;

  modal.querySelectorAll('[data-mic]').forEach((b) => {
    b.onclick = () => {
      if (stop) { stop(); return; }
      const key = b.dataset.mic;
      const input = $(`#f-${key}`, modal);
      b.classList.add('listening');
      b.innerHTML = STOP;
      const reset = () => { stop = null; b.classList.remove('listening'); b.innerHTML = MIC; };
      try {
        stop = listen({
          onInterim: (t) => { input.value = t; },
          onDone: (t) => {
            reset();
            if (!t) return;
            if (key === 'name') input.value = cleanName(t);
            else if (key === 'description') input.value = cleanDescription(t);
            else { const p = parsePrice(t); input.value = p ? formatPrice(p) : t; }
          },
          onError: (msg) => { reset(); const err = $('#ed-err', modal); err.textContent = msg; err.hidden = false; },
        });
      } catch { reset(); }
    };
  });

  $('#ed-save', modal).onclick = async () => {
    const err = $('#ed-err', modal);
    const name = $('#f-name', modal).value.trim();
    const description = $('#f-description', modal).value.trim();
    const priceText = $('#f-price', modal).value.trim();
    const price = priceText ? parsePrice(priceText) : null;
    if (priceText && !price) { err.textContent = 'Please enter a price like "$20", "free" or "best offer".'; err.hidden = false; return; }
    const patch = { name, description, price };
    if (!l.status) patch.status = 'available';
    try {
      await saveListing(item.id, patch);
      listings[item.id] = { ...l, ...patch };
      close();
      renderRows();
      toast(`Saved #${item.id}`);
    } catch { err.textContent = 'Could not save. Check your connection.'; err.hidden = false; }
  };
}

// ---------- Tabs ----------
function showTab(tab) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  setupEl.hidden = tab !== 'setup';
  manageEl.hidden = tab !== 'manage';
  if (tab === 'manage') renderManage();
  else if (phase === 'ask' && step === 0) renderSetup();
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

// ---------- Start ----------
const key = new URLSearchParams(location.hash.slice(1)).get('key');
const ok = await signInAdmin(key).catch(() => false);
if (!ok) {
  document.getElementById('gate').hidden = false;
  if (key) document.getElementById('gate-msg').textContent = "This link's key wasn't accepted. Please check you have the full link.";
} else {
  document.getElementById('app').hidden = false;
  catalog = await loadCatalog();
  let first = true;
  subscribe((data) => {
    listings = { ...data };
    if (first) {
      first = false;
      switchDeck('todo');
    } else if (!manageEl.hidden) {
      renderRows();
    }
  });
}
