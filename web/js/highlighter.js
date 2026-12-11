// highlighter.js - Custom biblical name & search-hit HTML highlighter with dark-mode contrast lifting.

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHexColor(hex, fallback = '#B00020') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
}

export function liftColorForDark(hex) {
  const safe = sanitizeHexColor(hex, '#E6E6E6');
  const m = /^#([0-9a-f]{6})$/i.exec(safe);
  if (!m) return '#E6E6E6';
  let r = parseInt(m[1].slice(0, 2), 16);
  let g = parseInt(m[1].slice(2, 4), 16);
  let b = parseInt(m[1].slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum < 145) {
    const f = Math.min(0.72, (145 - lum) / 170);
    r = Math.min(255, Math.round(r + (255 - r) * f));
    g = Math.min(255, Math.round(g + (255 - g) * f));
    b = Math.min(255, Math.round(b + (255 - b) * f));
  }
  const h = v => v.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

// Linear-time O(m + n) wildcard matcher (* and ?) — zero RegExp, immune to ReDoS
function globMatchLinear(pat, str) {
  let pi = 0, si = 0, starIdx = -1, matchIdx = 0;
  const pLen = pat.length;
  const sLen = str.length;
  while (si < sLen) {
    if (pi < pLen && (pat[pi] === '?' || pat[pi] === str[si])) {
      pi++;
      si++;
    } else if (pi < pLen && pat[pi] === '*') {
      starIdx = pi++;
      matchIdx = si;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      si = ++matchIdx;
    } else {
      return false;
    }
  }
  while (pi < pLen && pat[pi] === '*') pi++;
  return pi === pLen;
}

export class KJVHighlighter {
  constructor() {
    this.enabled = true;
    this.darkMode = false;
    this.rules = [];
    this.exactMap = new Map();
    this.foldMap = new Map();
    this.phrases = [];
    this.searchPatterns = [];
    this.searchPhrases = [];
    this.searchWhole = true;
    this.searchCase = false;
  }

  setRules(rules) {
    this.rules = rules || [];
    this.exactMap.clear();
    this.foldMap.clear();
    this.phrases = [];
    for (let i = 0; i < this.rules.length; i++) {
      const r = this.rules[i];
      if (!r.enabled) continue;
      for (const raw of r.words || []) {
        const item = raw.trim();
        if (!item) continue;
        if (item.includes(' ')) {
          const parts = item.split(/\s+/).filter(Boolean).map(p => (r.caseSensitive ? p : p.toLowerCase()));
          if (parts.length > 1) {
            this.phrases.push({ parts, ruleIdx: i, caseSensitive: !!r.caseSensitive });
            continue;
          }
        }
        if (r.caseSensitive) {
          if (!this.exactMap.has(item)) this.exactMap.set(item, i);
        } else {
          const k = item.toLowerCase();
          if (!this.foldMap.has(k)) this.foldMap.set(k, i);
        }
      }
    }
  }

  compilePattern(raw, wholeWords, caseSensitive) {
    const text = (caseSensitive ? raw : raw.toLowerCase()).slice(0, 120);
    const isGlob = text.includes('*') || text.includes('?');
    return {
      text,
      isGlob,
      globPat: isGlob ? (wholeWords ? text : `*${text}*`) : ''
    };
  }

  matchPattern(p, baseWord) {
    const w = this.searchCase ? baseWord : baseWord.toLowerCase();
    if (p.isGlob) return globMatchLinear(p.globPat, w);
    return this.searchWhole ? p.text === w : w.includes(p.text);
  }

  setSearch(words, wholeWords = true, caseSensitive = false) {
    this.searchWhole = wholeWords;
    this.searchCase = caseSensitive;
    this.searchPatterns = [];
    this.searchPhrases = [];
    for (const raw of words || []) {
      const item = (raw || '').trim();
      if (!item) continue;
      if (item.includes(' ')) {
        const parts = item.split(/\s+/).filter(Boolean).map(p => this.compilePattern(p, wholeWords, caseSensitive));
        if (parts.length > 1) this.searchPhrases.push(parts);
        else if (parts.length === 1) this.searchPatterns.push(parts[0]);
      } else {
        this.searchPatterns.push(this.compilePattern(item, wholeWords, caseSensitive));
      }
    }
  }

  isHit(baseWord) {
    if (this.searchPatterns.length === 0) return false;
    for (const p of this.searchPatterns) {
      if (this.matchPattern(p, baseWord)) return true;
    }
    return false;
  }

  lookupRule(baseWord) {
    if (this.exactMap.has(baseWord)) return this.exactMap.get(baseWord);
    const low = baseWord.toLowerCase();
    if (this.foldMap.has(low)) return this.foldMap.get(low);
    return -1;
  }

  highlightText(text) {
    if (!text) return '';
    // Tokenize words with exact character positions (mirrors KJVHighlighter.pas)
    const words = [];
    const re = /[A-Za-z]+(?:-[A-Za-z]+)*(?:[\u2019']s)?/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const full = m[0];
      const base = full.replace(/[\u2019']s$/i, '');
      words.push({
        start: m.index,
        end: m.index + full.length,
        base,
        fold: base.toLowerCase(),
        ruleIdx: -1,
        hit: false,
        merged: false
      });
    }

    if (this.enabled && this.rules.length > 0) {
      for (const w of words) {
        w.ruleIdx = this.lookupRule(w.base);
      }
      for (const ph of this.phrases) {
        const len = ph.parts.length;
        for (let i = 0; i <= words.length - len; i++) {
          let ok = true;
          for (let j = 0; j < len; j++) {
            const val = ph.caseSensitive ? words[i + j].base : words[i + j].fold;
            if (val !== ph.parts[j]) { ok = false; break; }
            if (j > 0) {
              const between = text.slice(words[i + j - 1].end, words[i + j].start);
              if (!/^ +$/.test(between)) { ok = false; break; }
            }
          }
          if (ok) {
            for (let j = 0; j < len; j++) {
              words[i + j].ruleIdx = ph.ruleIdx;
              words[i + j].merged = j > 0;
            }
          }
        }
      }
    }

    for (const w of words) {
      w.hit = this.isHit(w.base);
    }

    // Exact-phrase search hits: only highlight consecutive runs that match the full phrase
    for (const ph of this.searchPhrases) {
      const len = ph.length;
      let i = 0;
      while (i <= words.length - len) {
        let ok = true;
        for (let j = 0; j < len; j++) {
          if (!this.matchPattern(ph[j], words[i + j].base)) { ok = false; break; }
        }
        if (ok) {
          words[i].merged = false;
          for (let j = 0; j < len; j++) {
            words[i + j].hit = true;
            if (j > 0) words[i + j].merged = true;
          }
          if (i + len < words.length && words[i + len].merged) {
            words[i + len].merged = false;
          }
          i += len;
        } else {
          i++;
        }
      }
    }

    let out = '';
    let cursor = 0;
    for (let i = 0; i < words.length; i++) {
      if (words[i].merged) continue;
      let j = i;
      while (j + 1 < words.length && words[j + 1].merged) j++;
      const ruleIdx = words[i].ruleIdx;
      let isHit = words[i].hit;
      for (let k = i + 1; k <= j; k++) if (words[k].hit) isHit = true;

      if (ruleIdx >= 0 || isHit) {
        out += escapeHtml(text.slice(cursor, words[i].start));
        const spanText = escapeHtml(text.slice(words[i].start, words[j].end));
        let style = '';
        if (ruleIdx >= 0) {
          const r = this.rules[ruleIdx];
          const safeColor = sanitizeHexColor(r.color);
          const col = this.darkMode ? liftColorForDark(safeColor) : safeColor;
          style += `color:${col};`;
          if (r.bold) style += 'font-weight:700;';
          if (r.italic) style += 'font-style:italic;';
        }
        const cls = isHit ? 'hl-hit' : 'hl-rule';
        out += `<span class="${cls}"${style ? ` style="${style}"` : ''}>${spanText}</span>`;
        cursor = words[j].end;
      }
    }
    out += escapeHtml(text.slice(cursor));
    return out;
  }
}
