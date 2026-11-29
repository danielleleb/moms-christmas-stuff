// Turns raw speech transcripts into a clean name, description and price.
// Runs entirely in the browser: no API, no cost.

const FILLERS = /\b(um+|uh+|erm|er|ah|hmm+|you know|i guess|basically|okay so|ok so)\b[,.]?/gi;
const LEADING = /^(so|okay|ok|well|and|alright|right)[,\s]+/i;
const NAME_LEAD = /^(this is|this one is|that is|that's|it is|it's|these are|those are|they are|they're|we have|here is|here's|i have|i've got|an?|the|my|some)\s+/i;
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'from']);

function squash(s) {
  return String(s || '')
    .replace(FILLERS, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/([,.!?]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLead(s, re) {
  let prev;
  do { prev = s; s = s.replace(re, '').trim(); } while (s !== prev);
  return s;
}

export function cleanName(raw) {
  let s = squash(raw);
  s = stripLead(s, LEADING);
  s = stripLead(s, NAME_LEAD);
  s = s.replace(/^[,.\s]+|[,.!?\s]+$/g, '');
  if (!s) return '';
  return s.split(' ').map((w, i) => {
    const lower = w.toLowerCase();
    if (i > 0 && SMALL.has(lower)) return lower;
    if (/[A-Z].*[A-Z]/.test(w)) return w; // keep acronyms like LED
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(' ');
}

export function cleanDescription(raw) {
  let s = squash(raw);
  s = stripLead(s, LEADING);
  if (!s) return '';
  s = s.replace(/\bi\b/g, 'I');
  s = s.replace(/(^|[.!?]\s+)([a-z])/g, (_, p, c) => p + c.toUpperCase());
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

const UNITS = { zero: 0, oh: 0, one: 1, a: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Parses a run of number words ("one hundred twenty five") -> 125, or null.
function wordsToNumber(words) {
  let total = 0, cur = 0, seen = false;
  for (const w of words) {
    if (w in UNITS) { cur += UNITS[w]; seen = true; }
    else if (w in TENS) { cur += TENS[w]; seen = true; }
    else if (w === 'hundred') { cur = (cur || 1) * 100; seen = true; }
    else if (w === 'thousand') { total += (cur || 1) * 1000; cur = 0; seen = true; }
    else if (w === 'and') continue;
    else return null;
  }
  return seen ? total + cur : null;
}

// Replaces spelled-out numbers in text with digits.
function digitize(text) {
  const tokens = text.split(/\s+/);
  const out = [];
  let run = [];
  const numberish = (w) => w in UNITS || w in TENS || w === 'hundred' || w === 'thousand';
  const flush = () => {
    if (!run.length) return;
    while (run.length && run[run.length - 1] === 'and') { run.pop(); }
    const n = wordsToNumber(run);
    if (n !== null) out.push(String(n)); else out.push(...run);
    run = [];
  };
  for (const t of tokens) {
    const w = t.replace(/[^a-z0-9.$-]/g, '');
    // "a" only counts as a number right before "dollar"/"buck" etc, handled below; skip it here
    if (numberish(w) && w !== 'a' && w !== 'oh') {
      // "seven fifty" means 7.50, so a tens word right after a unit starts a new number
      const last = run[run.length - 1];
      if (w in TENS && last in UNITS) flush();
      run.push(w);
    }
    else if (w === 'and' && run.length) run.push(w);
    else { flush(); out.push(t); }
  }
  flush();
  return out.join(' ');
}

// Returns { type: 'amount'|'free'|'offer', amount: number|null, obo: boolean } or null if not understood.
export function parsePrice(raw) {
  let s = ' ' + squash(raw).toLowerCase().replace(/[,]/g, ' ').replace(/-/g, ' ') + ' ';
  const obo = /\b(best offer|or best|obo|o b o|make (me )?an offer|offers?|negotiable|or offer)\b/.test(s);
  if (/\b(free|no charge|nothing|give (it )?away|giveaway)\b/.test(s)) return { type: 'free', amount: null, obo: false };

  s = s.replace(/\ba (dollar|buck)\b/g, '1 $1');
  s = s.replace(/\bhalf a dollar\b/g, '0.50');
  s = s.replace(/\b(a|one) quarter\b/g, '0.25');
  s = digitize(s);

  let amount = null;
  let m;
  if ((m = s.match(/\$\s*(\d+(?:\.\d{1,2})?)/))) amount = parseFloat(m[1]);
  else if ((m = s.match(/(\d+)\s*(?:dollars?|bucks?)\s*(?:and\s*)?(\d{1,2})\s*(?:cents?)?\b/))) amount = parseInt(m[1]) + parseInt(m[2]) / 100;
  else if ((m = s.match(/(\d+(?:\.\d{1,2})?)\s*(?:dollars?|bucks?|\$)/))) amount = parseFloat(m[1]);
  else if ((m = s.match(/(\d+)\s*cents?\b/))) amount = parseInt(m[1]) / 100;
  else if ((m = s.match(/\b(\d{1,3})\s+(\d{2})\b/))) amount = parseInt(m[1]) + parseInt(m[2]) / 100; // "seven fifty" -> 7 50
  else if ((m = s.match(/(\d+(?:\.\d{1,2})?)/))) amount = parseFloat(m[1]);

  if (amount !== null && amount > 0) return { type: 'amount', amount: Math.round(amount * 100) / 100, obo };
  if (amount === 0) return { type: 'free', amount: null, obo: false };
  if (obo) return { type: 'offer', amount: null, obo: false };
  return null;
}

export function formatPrice(p) {
  if (!p) return '';
  if (p.type === 'free') return 'Free';
  if (p.type === 'offer') return 'Best offer';
  const n = Number(p.amount);
  const str = Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
  return p.obo ? `${str} or best offer` : str;
}
