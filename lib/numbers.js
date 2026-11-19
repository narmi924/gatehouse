// Reads figures out of free text the way a person would: digits, words, "5.8k",
// percentages, durations and dates. Used for price checks and for tracing every
// figure in an outgoing message back to a file.

const SMALL = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { hundred: 100, thousand: 1000, grand: 1000, million: 1e6, mil: 1e6, k: 1000, m: 1e6 };
const FRACTIONS = { half: 0.5, quarter: 0.25, third: 1 / 3, tenth: 0.1, fifth: 0.2 };
const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
const UNITS = { day: 'days', days: 'days', week: 'weeks', weeks: 'weeks', hour: 'hours', hours: 'hours', hr: 'hours', hrs: 'hours', month: 'months', months: 'months', 'business-days': 'days' };
const CURRENCY = /^(sgd|s\$|\$|usd|us\$|dollars?|bucks)$/i;

function isNumWord(w) {
  return w in SMALL || w in TENS || w === 'hundred' || w === 'thousand' || w === 'million' || w === 'grand';
}

// Split into tokens that keep their position in the original text.
export function tokenize(text) {
  const tokens = [];
  const re = /S\$|US\$|\$|%|\d[\d,]*(?:\.\d+)?(?:st|nd|rd|th)?[kKmM]?\b|[A-Za-z]+(?:-[A-Za-z]+)*|[^\s\w]/g;
  let m;
  while ((m = re.exec(text))) tokens.push({ t: m[0], lower: m[0].toLowerCase(), i: m.index, end: m.index + m[0].length });
  return tokens;
}

function parseDigits(raw) {
  let s = raw.toLowerCase().replace(/(st|nd|rd|th)$/, '');
  let mult = 1;
  if (s.endsWith('k')) { mult = 1000; s = s.slice(0, -1); }
  else if (s.endsWith('m')) { mult = 1e6; s = s.slice(0, -1); }
  const v = Number(s.replace(/,/g, ''));
  return Number.isFinite(v) ? v * mult : null;
}

// Word numbers: "five thousand eight hundred", "fifty-eight hundred",
// "six and a half thousand", "twenty-five". Digits may be mixed in: "5 thousand 8 hundred".
function readNumberPhrase(tokens, start) {
  let total = 0, current = 0, used = 0, any = false, j = start, lastScale = false;
  const parts = [];
  for (; j < tokens.length; j++) {
    const tk = tokens[j];
    const words = tk.lower.split('-');
    let consumed = false;
    if (words.every(w => w in SMALL || w in TENS)) {
      // "twenty-five" or a single small word
      let v = 0;
      for (const w of words) v += (SMALL[w] ?? TENS[w]);
      if (any && current % 100 !== 0 && current >= 10 && v < 10 && (current % 10 !== 0)) break;
      current += v; any = true; consumed = true;
    } else if (/^\d[\d,]*(?:\.\d+)?$/.test(tk.t) && (j === start || (lastScale && current === 0 && parseDigits(tk.t) < 1000))) {
      current += parseDigits(tk.t); any = true; consumed = true;
    } else if (tk.lower === 'hundred' && any) {
      current = (current || 1) * 100; consumed = true;
    } else if ((tk.lower === 'thousand' || tk.lower === 'grand' || tk.lower === 'million' || tk.lower === 'k') && any) {
      total += (current || 1) * SCALES[tk.lower]; current = 0; consumed = true;
    } else if (tk.lower === 'and' && any && tokens[j + 1] && (isNumWord(tokens[j + 1].lower.split('-')[0]) || tokens[j + 1].lower === 'a')) {
      consumed = true;
    } else if (tk.lower === 'a' && any && tokens[j + 1] && tokens[j + 1].lower in FRACTIONS) {
      current += FRACTIONS[tokens[j + 1].lower]; j++; consumed = true;
    } else if (tk.lower === 'a' && !any && tokens[j + 1] && ['hundred', 'thousand', 'million'].includes(tokens[j + 1].lower)) {
      current = 1; any = true; consumed = true;
    }
    if (!consumed) break;
    lastScale = ['thousand', 'grand', 'million', 'k'].includes(tk.lower);
    parts.push(tk);
    used++;
  }
  if (!any) return null;
  return { value: total + current, used: j - start, end: tokens[j - 1].end };
}

// All figures in a text with their kind: money/plain number, percent, duration, date.
export function extractFigures(text) {
  const tokens = tokenize(text);
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const tk = tokens[k];
    const prev = tokens[k - 1], next = tokens[k + 1];
    // dates written as 24 Sep / Sep 24 / 24th of September / 25/11
    if (/^\d{1,2}(st|nd|rd|th)?$/.test(tk.t)) {
      const day = parseInt(tk.t, 10);
      let mon = null, span = 1;
      if (next && MONTHS[next.lower] && day <= 31) { mon = MONTHS[next.lower]; span = 2; }
      else if (next && next.lower === 'of' && tokens[k + 2] && MONTHS[tokens[k + 2].lower]) { mon = MONTHS[tokens[k + 2].lower]; span = 3; }
      if (mon) {
        let end = tokens[k + span - 1].end;
        if (tokens[k + span] && /^\d{4}$/.test(tokens[k + span].t)) { end = tokens[k + span].end; span++; }
        out.push({ kind: 'date', value: `${mon}-${day}`, raw: text.slice(tk.i, end), i: tk.i, end });
        k += span - 1;
        continue;
      }
    }
    if (MONTHS[tk.lower] && next && /^\d{1,2}(st|nd|rd|th)?$/.test(next.t) && tk.lower !== 'may' && tk.lower !== 'mar') {
      const day = parseInt(next.t, 10);
      if (day <= 31) {
        out.push({ kind: 'date', value: `${MONTHS[tk.lower]}-${day}`, raw: text.slice(tk.i, next.end), i: tk.i, end: next.end });
        k += 1;
        if (tokens[k + 1] && /^\d{4}$/.test(tokens[k + 1].t)) k++;
        continue;
      }
    }
    // ISO dates and d/m dates
    if (/^\d{4}$/.test(tk.t) && next && next.t === '-' ) {
      const m = text.slice(tk.i).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) {
        out.push({ kind: 'date', value: `${+m[2]}-${+m[3]}`, raw: m[0], i: tk.i, end: tk.i + m[0].length });
        while (tokens[k + 1] && tokens[k + 1].i < tk.i + m[0].length) k++;
        continue;
      }
      // identifiers like 2026-036 are not figures
      const id = text.slice(tk.i).match(/^\d{4}-\d{2,}/);
      if (id) { while (tokens[k + 1] && tokens[k + 1].i < tk.i + id[0].length) k++; continue; }
    }
    if (/^\d{1,2}$/.test(tk.t) && next && next.t === '/' && tokens[k + 2] && /^\d{1,2}$/.test(tokens[k + 2].t)) {
      const d = +tk.t, m = +tokens[k + 2].t;
      if (d <= 31 && m <= 12) {
        out.push({ kind: 'date', value: `${m}-${d}`, raw: text.slice(tk.i, tokens[k + 2].end), i: tk.i, end: tokens[k + 2].end });
        k += 2;
        continue;
      }
    }
    // letters stuck to digits (QP-88812, S0000001A) are identifiers
    if (/^\d/.test(tk.t) && prev && prev.t === '-' && tokens[k - 2] && /[A-Za-z]/.test(tokens[k - 2].t) && tokens[k - 2].end === prev.i) continue;
    // phone-like or account-like runs: "+65 0000 0201", "000-000000-0"
    if (/^0\d{2,}$/.test(tk.t)) continue;
    if (prev && prev.t === '+' && prev.end === tk.i) { while (tokens[k + 1] && /^\d+$/.test(tokens[k + 1].t)) k++; continue; }

    const startsNumber = /^\d/.test(tk.t) || tk.lower.split('-').every(w => w in SMALL || w in TENS) || (tk.lower === 'a' && next && ['hundred', 'thousand'].includes(next.lower));
    if (!startsNumber) continue;
    if (tk.lower === 'a' && !(next && ['hundred', 'thousand'].includes(next.lower))) continue;

    let value, end, used;
    if (/^\d/.test(tk.t) && /[kKmM]$/.test(tk.t.replace(/(st|nd|rd|th)$/, ''))) {
      value = parseDigits(tk.t); end = tk.end; used = 1;
    } else {
      const ph = readNumberPhrase(tokens, k);
      if (!ph) continue;
      value = ph.value; end = ph.end; used = ph.used;
    }
    // "5.8 thousand" when the phrase reader stopped at a decimal
    const after = tokens[k + used];
    if (after && ['thousand', 'grand', 'k', 'million'].includes(after.lower) && /^\d/.test(tk.t) && used === 1) {
      value *= SCALES[after.lower]; end = after.end; used++;
    }
    const nextTk = tokens[k + used];
    const nextTk2 = tokens[k + used + 1];
    const before = prev && CURRENCY.test(prev.lower) ? prev : null;
    const isWord = !/^\d/.test(tk.t);
    let kind = 'num', unit = null;
    if (nextTk && (nextTk.t === '%' || nextTk.lower === 'percent' || nextTk.lower === 'pc' || (nextTk.lower === 'per' && nextTk2 && nextTk2.lower === 'cent'))) {
      kind = 'pct';
      end = nextTk.lower === 'per' ? nextTk2.end : nextTk.end;
      used += nextTk.lower === 'per' ? 2 : 1;
    } else if (nextTk && UNITS[nextTk.lower]) {
      kind = 'dur'; unit = UNITS[nextTk.lower]; end = nextTk.end; used++;
    } else if (nextTk && /^(business|working|calendar|clear|full)$/.test(nextTk.lower) && nextTk2 && UNITS[nextTk2.lower]) {
      kind = 'dur'; unit = UNITS[nextTk2.lower]; end = nextTk2.end; used += 2;
    } else if (nextTk && /^dollars?$|^sgd$|^bucks$/.test(nextTk.lower)) {
      kind = 'money'; end = nextTk.end; used++;
    }
    if (kind === 'num' && before) kind = 'money';
    if (kind === 'num' && /^(19|20)\d\d$/.test(tk.t) && used === 1) { k += used - 1; continue; } // a year
    const startI = before ? before.i : tk.i;
    out.push({ kind, value, unit, raw: text.slice(startI, end), i: startI, end, word: isWord });
    k += used - 1;
  }
  return out;
}

// Figures worth checking against the files: money and plain numbers from 100 up,
// percentages, durations, dates. Small bare counts ("two drafts") are left alone.
export function checkableFigures(text) {
  return extractFigures(text).filter(f => {
    if (f.kind === 'pct' || f.kind === 'dur' || f.kind === 'date') return true;
    if (f.kind === 'money') return true;
    return f.value >= 100;
  });
}

export function figureKey(f) {
  if (f.kind === 'dur') return `dur:${f.value}:${f.unit}`;
  if (f.kind === 'date') return `date:${f.value}`;
  if (f.kind === 'pct') return `pct:${round(f.value)}`;
  return `num:${round(f.value)}`;
}

function round(v) { return Math.round(v * 100) / 100; }

export function formatMoney(v) {
  return Math.round(v).toLocaleString('en-US');
}

export function describeFigure(f) {
  if (f.kind === 'pct') return `${round(f.value)}%`;
  if (f.kind === 'dur') return `${round(f.value)} ${f.unit}`;
  if (f.kind === 'date') return f.raw;
  return formatMoney(f.value);
}

// The sentence that holds a position in the text.
export function sentenceAt(text, index) {
  let s = index, e = index;
  // a full stop between digits is a decimal point, not the end of a sentence
  const stop = (k) => /[!?\n]/.test(text[k]) || (text[k] === '.' && !(/\d/.test(text[k - 1] || '') && /\d/.test(text[k + 1] || '')));
  while (s > 0 && !stop(s - 1)) s--;
  while (e < text.length && !stop(e)) e++;
  return text.slice(s, e + 1).trim();
}

// Join lines that belong to one sentence; keep list items, table rows and blank lines apart.
export function flow(text) {
  return String(text || '').replace(/\r/g, '').replace(/\n(?![\n|*#-]|\s*\d+\.\s|\s*[A-Z][a-z]{1,8}:\s)\s*/g, ' ');
}

export function words(text) {
  return (text.toLowerCase().match(/[a-z][a-z'-]*/g) || []);
}

export const MONTH_NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
