// reference.js - Lazy-loaded Historical Reference Engine & Mobile Metro UI Controller
// Unifies verbatim public-domain / CC-BY-SA datasets staged in web/data/ref/:
//   1. Noah Webster's 1828 Dictionary (alphabetically sharded a.json..z.json)
//   2. Strong's Exhaustive Concordance (1890) Hebrew, Aramaic & Greek Lexicons + per-book KJV Strong's tags
//   3. First Mentions Index (English KJV words, Strong's lemmas & Easton's 1897 Bible Dictionary)

import { escapeHtml } from './highlighter.js?v=264';

const $ = id => document.getElementById(id);
const fmtNum = n => Number(n || 0).toLocaleString('en-US');

// Deterministic KJV archaic spelling -> Webster 1828 headword fallback map (mirrors scripts/build_db.py)
const KJV_WEBSTER_FALLBACK = {
  SHEW: 'SHOW', SHEWED: 'SHOW', SHEWEST: 'SHOW', SHEWETH: 'SHOW', SHEWING: 'SHOW', SHEWN: 'SHOW',
  BASON: 'BASIN', BASONS: 'BASIN', MUSICK: 'MUSIC', PUBLICK: 'PUBLIC', PHYSICK: 'PHYSIC',
  TRAFFICK: 'TRAFFIC', MAGICK: 'MAGIC', LUNATICK: 'LUNATIC', HERETICK: 'HERETIC',
  STEDFAST: 'STEADFAST', THOROW: 'THROUGH', THOROWLY: 'THOROUGHLY', SITH: 'SINCE',
  WOT: 'WIT', WIST: 'WIT', SAITH: 'SAY', SAYEST: 'SAY', DOETH: 'DO', DOEST: 'DO',
  DOST: 'DO', DOTH: 'DO', HAST: 'HAVE', HATH: 'HAVE', SHALT: 'SHALL', WILT: 'WILL',
  ART: 'BE', WAST: 'BE', WERT: 'BE', GOETH: 'GO', GOEST: 'GO', COMETH: 'COME',
  COMEST: 'COME', LIETH: 'LIE', LIEST: 'LIE', DIETH: 'DIE', FLEETH: 'FLEE',
  SEETH: 'SEE', LOVEST: 'LOVE', LOVETH: 'LOVE', SPUE: 'SPEW', VAIL: 'VEIL',
  JUBILE: 'JUBILEE', CHUSE: 'CHOOSE', ENQUIRE: 'INQUIRE', ENQUIRED: 'INQUIRE',
  ENQUIRY: 'INQUIRY', INTREAT: 'ENTREAT', ENSAMPLE: 'EXAMPLE', PLOUGH: 'PLOW',
  PLOUGHED: 'PLOW', PLOUGHMAN: 'PLOWMAN', AXE: 'AX', FULFIL: 'FULFILL',
  SKILFUL: 'SKILLFUL', WILFUL: 'WILLFUL', WOOLLEN: 'WOOLEN', COUNSELLOR: 'COUNSELOR',
  TRAVELLER: 'TRAVELER', SAVIOUR: 'SAVIOR', LABOUR: 'LABOR', HONOUR: 'HONOR',
  FAVOUR: 'FAVOR', COLOUR: 'COLOR', ODOUR: 'ODOR', VAPOUR: 'VAPOR',
  ARMOUR: 'ARMOR', NEIGHBOUR: 'NEIGHBOR', SUCCOUR: 'SUCCOR', SAVOUR: 'SAVOR',
  CARCASE: 'CARCASS', MARVELLOUS: 'MARVELOUS'
};

const QUICK_ANCHORS = [
  'light', 'sin', 'grace', 'covenant', 'altar', 'faith', 'love',
  'atonement', 'redemption', 'mercy', 'blood', 'lamb', 'propitiation', 'sanctification'
];

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

// ---- Lazy JSON Caches (zero initial boot cost) ----
const cache = {
  strongsHeb: null,
  strongsGrk: null,
  websterShards: new Map(),
  bookTokens: new Map(),
  fmTheo: null,
  fmEng: null,
  fmStr: null,
  fmEngByTerm: null
};
const inflight = new Map();

function fetchJsonCached(relPath, cacheKey) {
  if (inflight.has(cacheKey)) return inflight.get(cacheKey);
  const url = new URL(`../data/ref/${relPath}`, import.meta.url).href;
  const p = fetch(url, { credentials: 'same-origin' })
    .then(res => {
      if (!res.ok) throw new Error(`Could not load ${relPath} (${res.status})`);
      return res.json();
    })
    .finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, p);
  return p;
}

export async function loadStrongsHebrew() {
  if (!cache.strongsHeb) cache.strongsHeb = await fetchJsonCached('strongs_hebrew.json', 'strongs_hebrew');
  return cache.strongsHeb;
}

export async function loadStrongsGreek() {
  if (!cache.strongsGrk) cache.strongsGrk = await fetchJsonCached('strongs_greek.json', 'strongs_greek');
  return cache.strongsGrk;
}

export async function lookupStrongs(rawId) {
  const m = /^([HG])0*(\d+)$/i.exec(String(rawId || '').trim());
  if (!m) return null;
  const id = `${m[1].toUpperCase()}${parseInt(m[2], 10)}`;
  const dict = id.startsWith('H') ? await loadStrongsHebrew() : await loadStrongsGreek();
  const entry = dict[id];
  return entry ? { id, ...entry } : null;
}

export async function loadBookTokens(bookNum) {
  const num = Number(bookNum);
  if (!Number.isInteger(num) || num < 1 || num > 66) return null;
  if (cache.bookTokens.has(num)) return cache.bookTokens.get(num);
  const pad = String(num).padStart(2, '0');
  const data = await fetchJsonCached(`verses_by_book/${pad}.json`, `book_${pad}`);
  cache.bookTokens.set(num, data);
  return data;
}

export async function loadWebsterShard(letter) {
  const ch = String(letter || 'a').toLowerCase().replace(/[^a-z]/g, '')[0] || 'a';
  if (cache.websterShards.has(ch)) return cache.websterShards.get(ch);
  const data = await fetchJsonCached(`webster_1828/${ch}.json`, `webster_${ch}`);
  cache.websterShards.set(ch, data);
  return data;
}

function websterCandidates(rawWord) {
  const u = String(rawWord || '').replace(/\u2019/g, "'").trim().toUpperCase();
  if (!u) return [];
  const out = [u];
  if (KJV_WEBSTER_FALLBACK[u]) out.push(KJV_WEBSTER_FALLBACK[u]);
  if (u.endsWith("'S")) out.push(u.slice(0, -2));
  if (u.includes('-')) {
    out.push(u.replace(/-/g, ''), u.replace(/-/g, ' '));
  }
  if (u.includes('OUR')) out.push(u.replace(/OUR/g, 'OR'));
  if (u.endsWith('CK')) out.push(u.slice(0, -1));
  const add = s => { if (s && s.length >= 2) out.push(s); };
  if (u.endsWith('IETH') && u.length > 5) { add(u.slice(0, -4) + 'Y'); add(u.slice(0, -4) + 'IE'); }
  if (u.endsWith('IEST') && u.length > 5) { add(u.slice(0, -4) + 'Y'); add(u.slice(0, -4) + 'IE'); }
  if (u.endsWith('ETH') && u.length > 4) { const s = u.slice(0, -3); add(s); add(s + 'E'); if (s.length >= 2 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1)); }
  if (u.endsWith('EST') && u.length > 4) { const s = u.slice(0, -3); add(s); add(s + 'E'); if (s.length >= 2 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1)); }
  if (u.endsWith('IED') && u.length > 4) { add(u.slice(0, -3) + 'Y'); add(u.slice(0, -3) + 'IE'); }
  if (u.endsWith('ED') && u.length > 3) { const s = u.slice(0, -2); add(s); add(s + 'E'); if (s.length >= 2 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1)); }
  if (u.endsWith('ING') && u.length > 4) { const s = u.slice(0, -3); add(s); add(s + 'E'); if (s.length >= 2 && s[s.length - 1] === s[s.length - 2]) add(s.slice(0, -1)); }
  if (u.endsWith('IES') && u.length > 4) add(u.slice(0, -3) + 'Y');
  if (u.endsWith('ES') && u.length > 3) { add(u.slice(0, -2)); add(u.slice(0, -1)); }
  if (u.endsWith('S') && u.length > 2) add(u.slice(0, -1));
  return Array.from(new Set(out));
}

export async function lookupWebsterWord(rawWord) {
  const cands = websterCandidates(rawWord);
  for (const cand of cands) {
    const ch = cand.toLowerCase().replace(/[^a-z]/g, '')[0];
    if (!ch) continue;
    try {
      const shard = await loadWebsterShard(ch);
      if (shard[cand]) return { headword: cand, entries: shard[cand] };
    } catch {
      // ignore missing shard
    }
  }
  return null;
}

export async function loadFirstMentionsTheological() {
  if (!cache.fmTheo) cache.fmTheo = await fetchJsonCached('first_mentions_theological.json', 'fm_theo');
  return cache.fmTheo;
}

export async function loadFirstMentionsEnglish() {
  if (!cache.fmEng) {
    const raw = await fetchJsonCached('first_mentions_english.json', 'fm_eng');
    cache.fmEng = raw.rows || [];
    cache.fmEngByTerm = new Map();
    for (const r of cache.fmEng) cache.fmEngByTerm.set(r[0], r);
  }
  return cache.fmEng;
}

export async function loadFirstMentionsStrongs() {
  if (!cache.fmStr) {
    const raw = await fetchJsonCached('first_mentions_strongs.json', 'fm_str');
    cache.fmStr = raw.rows || [];
  }
  return cache.fmStr;
}

// ---- UI Controller ----
let host = null;
let wired = false;

const state = {
  // Strong's view
  strongsFilter: 'verse',     // 'verse' | 'all' | 'Hebrew' | 'Aramaic' | 'Greek'
  strongsQuery: '',
  activeStrongsId: null,
  strongsHistory: [],
  strongsBackLabel: '&larr; resources',
  // Webster view
  websterLetter: 'G',
  websterQuery: '',
  activeWebsterHeadword: null,
  // First Mentions view
  fmMode: 'theological',      // 'theological' | 'english' | 'strongs'
  fmQuery: '',
  activeFmKey: null
};

export function initReferenceUI(callbacks) {
  host = callbacks;
  if (wired) return;
  wired = true;

  // --- Strong's Wiring ---
  $('btnStrongsBack')?.addEventListener('click', () => {
    if (state.activeStrongsId) {
      state.activeStrongsId = null;
      $('strongsDetailPane')?.classList.add('hidden');
      $('strongsListPane')?.classList.remove('hidden');
      if ($('btnStrongsBack')) $('btnStrongsBack').innerHTML = state.strongsBackLabel || '&larr; resources';
      if ($('strongsHeaderTitle')) $('strongsHeaderTitle').textContent = "strong's concordance";
      renderStrongsList();
      if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
    } else {
      host.onBackToHub();
    }
  });
  $('strongsFilterChips')?.querySelectorAll('[data-sflt]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.strongsFilter = btn.dataset.sflt || 'verse';
      syncStrongsChips();
      renderStrongsList();
    });
  });
  $('edtStrongsSearch')?.addEventListener('input', () => {
    state.strongsQuery = $('edtStrongsSearch').value.trim();
    if (state.strongsQuery && state.strongsFilter === 'verse') {
      state.strongsFilter = 'all';
      syncStrongsChips();
    }
    renderStrongsList();
  });

  // --- Webster 1828 Wiring ---
  const alphaBar = $('websterAlphaBar');
  if (alphaBar && alphaBar.childElementCount === 0) {
    alphaBar.innerHTML = ALPHA.map(ch =>
      `<button class="ref-alpha-btn${ch === state.websterLetter ? ' active' : ''}" data-wch="${ch}" type="button">${ch}</button>`
    ).join('');
    alphaBar.querySelectorAll('[data-wch]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.websterLetter = btn.dataset.wch;
        state.websterQuery = '';
        if ($('edtWebsterSearch')) $('edtWebsterSearch').value = '';
        syncWebsterAlpha();
        renderWebsterList();
      });
    });
  }
  $('btnWebsterBack')?.addEventListener('click', () => {
    if (state.activeWebsterHeadword) {
      state.activeWebsterHeadword = null;
      $('websterDetailPane')?.classList.add('hidden');
      $('websterListPane')?.classList.remove('hidden');
      if ($('btnWebsterBack')) $('btnWebsterBack').innerHTML = '&larr; resources';
      if ($('websterHeaderTitle')) $('websterHeaderTitle').textContent = "webster's 1828";
      renderWebsterList();
      if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
    } else {
      host.onBackToHub();
    }
  });
  let webTimer = null;
  $('edtWebsterSearch')?.addEventListener('input', () => {
    clearTimeout(webTimer);
    webTimer = setTimeout(() => {
      const q = ($('edtWebsterSearch')?.value || '').trim();
      state.websterQuery = q;
      const firstAlpha = q.toUpperCase().replace(/[^A-Z]/g, '')[0];
      if (firstAlpha && firstAlpha !== state.websterLetter) {
        state.websterLetter = firstAlpha;
        syncWebsterAlpha();
      }
      renderWebsterList();
    }, 120);
  });

  // --- First Mentions Wiring ---
  const anchorWrap = $('fmAnchorChips');
  if (anchorWrap && anchorWrap.childElementCount === 0) {
    anchorWrap.innerHTML = QUICK_ANCHORS.map(term =>
      `<button class="carol-chip ref-anchor-chip" data-fmanchor="${term}" type="button">${term}</button>`
    ).join('');
    anchorWrap.querySelectorAll('[data-fmanchor]').forEach(btn => {
      btn.addEventListener('click', () => {
        const term = btn.dataset.fmanchor;
        state.fmMode = 'theological';
        state.fmQuery = term;
        if ($('edtFmSearch')) $('edtFmSearch').value = term;
        syncFmChips();
        renderFirstMentionsList();
      });
    });
  }
  $('btnFirstMentionsBack')?.addEventListener('click', () => {
    host.onBackToHub();
  });
  $('fmModeChips')?.querySelectorAll('[data-fmmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.fmMode = btn.dataset.fmmode || 'theological';
      syncFmChips();
      renderFirstMentionsList();
    });
  });
  let fmTimer = null;
  $('edtFmSearch')?.addEventListener('input', () => {
    clearTimeout(fmTimer);
    fmTimer = setTimeout(() => {
      state.fmQuery = ($('edtFmSearch')?.value || '').trim();
      renderFirstMentionsList();
    }, 120);
  });
}

function syncStrongsChips() {
  $('strongsFilterChips')?.querySelectorAll('[data-sflt]').forEach(b =>
    b.classList.toggle('active', b.dataset.sflt === state.strongsFilter)
  );
}

function syncWebsterAlpha() {
  $('websterAlphaBar')?.querySelectorAll('[data-wch]').forEach(b =>
    b.classList.toggle('active', b.dataset.wch === state.websterLetter)
  );
}

function syncFmChips() {
  $('fmModeChips')?.querySelectorAll('[data-fmmode]').forEach(b =>
    b.classList.toggle('active', b.dataset.fmmode === state.fmMode)
  );
}

// =========================================================================
// 1. STRONG'S CONCORDANCE & VERSE INTERLINEAR STUDY VIEW
// =========================================================================
export async function openStrongsView(opts = {}) {
  state.activeStrongsId = null;
  state.strongsBackLabel = opts.backLabel || '&larr; resources';
  if ($('strongsView')) {
    $('strongsView').dataset.hasReturn = opts.backLabel ? 'true' : '';
  }
  if (opts.filter) state.strongsFilter = opts.filter;
  if (opts.query !== undefined) {
    state.strongsQuery = opts.query;
    if ($('edtStrongsSearch')) $('edtStrongsSearch').value = opts.query;
  }
  syncStrongsChips();

  if (opts.strongsId) {
    await showStrongsDetail(opts.strongsId);
    return;
  }
  $('strongsDetailPane')?.classList.add('hidden');
  $('strongsListPane')?.classList.remove('hidden');
  if ($('btnStrongsBack')) $('btnStrongsBack').innerHTML = state.strongsBackLabel;
  if ($('strongsHeaderTitle')) $('strongsHeaderTitle').textContent = "strong's concordance";
  await renderStrongsList();
}

async function renderStrongsList() {
  const listEl = $('strongsList');
  const sumEl = $('strongsSummary');
  if (!listEl) return;

  // Mode A: Active Verse Interlinear Word Study ("This Verse")
  if (state.strongsFilter === 'verse' && !state.strongsQuery) {
    const cur = host?.getCurrentVerse?.();
    if (!cur) {
      listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Select a verse first</div><p class="hub-empty-sub">Open any chapter in the Bible Reader to inspect every word\'s Hebrew or Greek Strong\'s entry.</p></div>';
      return;
    }
    if (sumEl) sumEl.textContent = `${cur.ref} • word study`;
    listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Loading Strong's tags for ${escapeHtml(cur.ref)}&hellip;</div></div>`;
    try {
      const bookNum = cur.book + 1; // app.js book is 0..65; ref books are 1..66
      const isNT = bookNum >= 40;
      const [bookData, lexDict] = await Promise.all([
        loadBookTokens(bookNum),
        isNT ? loadStrongsGreek() : loadStrongsHebrew()
      ]);
      const key = `${cur.chapterNum}:${cur.verseNum}`;
      const tokens = bookData?.v?.[key] || [];
      if (tokens.length === 0) {
        listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No Strong\'s tokens found for this verse</div></div>';
        return;
      }

      // Interlinear chip ribbon + unique Strong's cards for this verse
      const uniqueSids = [];
      const seenSid = new Set();
      const ribbonHtml = tokens.map(t => {
        const word = t[0];
        const sid = t[1] || '';
        if (sid && !seenSid.has(sid)) {
          seenSid.add(sid);
          uniqueSids.push({ sid, word });
        }
        if (sid) {
          return `<button class="ref-word-chip tagged" data-sid="${escapeHtml(sid)}" data-word="${escapeHtml(word)}" type="button"><span class="ref-wc-word">${escapeHtml(word)}</span><span class="ref-wc-id">${escapeHtml(sid)}</span></button>`;
        }
        return `<button class="ref-word-chip" data-word="${escapeHtml(word)}" type="button"><span class="ref-wc-word">${escapeHtml(word)}</span></button>`;
      }).join('');

      const cardsHtml = uniqueSids.map(({ sid, word }) => {
        const entry = lexDict[sid];
        if (!entry) return '';
        const firstRef = entry.first_mention_osis_ref ? `1st: ${entry.first_mention_osis_ref}` : '';
        return `
          <article class="ref-card" data-opensid="${escapeHtml(sid)}">
            <div class="ref-card-head">
              <div class="ref-card-title-row">
                <span class="ref-id-badge">${escapeHtml(sid)}</span>
                <span class="ref-lemma">${escapeHtml(entry.lemma || '')}</span>
                <span class="ref-translit">${escapeHtml(entry.transliteration || '')}</span>
              </div>
              <span class="ref-meta-pill">${escapeHtml(entry.language)}</span>
            </div>
            <div class="ref-card-sub">KJV here: <strong>${escapeHtml(word)}</strong> &bull; ${fmtNum(entry.total_occurrences)}&times; in KJV${firstRef ? ` &bull; ${escapeHtml(firstRef)}` : ''}</div>
            <div class="ref-card-def">${escapeHtml(entry.strongs_def || '')}</div>
            <div class="ref-card-actions">
              <button class="btn btn-sm btn-accent" data-act="detail" data-sid="${escapeHtml(sid)}" type="button">Full Lexicon</button>
              <button class="btn btn-sm" data-act="webster" data-word="${escapeHtml(word)}" type="button">Webster 1828</button>
              ${entry.first_mention_verse_id ? `<button class="btn btn-sm" data-act="jump" data-vid="${entry.first_mention_verse_id}" type="button">1st Mention</button>` : ''}
            </div>
          </article>`;
      }).join('');

      listEl.innerHTML = `
        <div class="ref-verse-banner">
          <div class="ref-vb-head">
            <span class="ref-vb-ref">${escapeHtml(cur.ref)}</span>
            <span class="ref-vb-tag">${isNT ? 'Greek NT' : 'Hebrew OT'} &bull; ${uniqueSids.length} lemmas</span>
          </div>
          <div class="ref-vb-hint">Tap any tagged word for Strong's lexicon, or any word for Noah Webster's 1828 definition:</div>
          <div class="ref-word-ribbon">${ribbonHtml}</div>
        </div>
        <div class="ref-cards-stack">${cardsHtml}</div>`;

      listEl.querySelectorAll('.ref-word-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          if (chip.dataset.sid) showStrongsDetail(chip.dataset.sid, chip.dataset.word);
          else host.openWebster(chip.dataset.word);
        });
      });
      wireRefCardActions(listEl);
    } catch (err) {
      listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load Strong's data</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
    }
    return;
  }

  // Mode B: Full Concordance Search / Browse (All / Hebrew / Aramaic / Greek)
  listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Loading Strong\'s 1890 Lexicon&hellip;</div></div>';
  try {
    const needHeb = state.strongsFilter !== 'Greek';
    const needGrk = state.strongsFilter === 'all' || state.strongsFilter === 'Greek';
    const [heb, grk] = await Promise.all([
      needHeb ? loadStrongsHebrew() : Promise.resolve({}),
      needGrk ? loadStrongsGreek() : Promise.resolve({})
    ]);

    const q = state.strongsQuery.trim();
    const qLow = q.toLowerCase();
    const exactIdMatch = /^([hg])0*(\d+)$/i.exec(q);
    const exactId = exactIdMatch ? `${exactIdMatch[1].toUpperCase()}${parseInt(exactIdMatch[2], 10)}` : '';

    const matches = [];
    const scanDict = dict => {
      for (const id in dict) {
        const e = dict[id];
        if (state.strongsFilter === 'Hebrew' && e.language !== 'Hebrew') continue;
        if (state.strongsFilter === 'Aramaic' && e.language !== 'Aramaic') continue;
        if (state.strongsFilter === 'Greek' && e.language !== 'Greek') continue;

        if (exactId) {
          if (id === exactId || id.startsWith(exactId)) matches.push({ id, ...e });
        } else if (!qLow) {
          matches.push({ id, ...e });
        } else {
          if (
            id.toLowerCase().includes(qLow) ||
            (e.transliteration && e.transliteration.toLowerCase().includes(qLow)) ||
            (e.lemma && e.lemma.includes(q)) ||
            (e.kjv_usage && e.kjv_usage.toLowerCase().includes(qLow)) ||
            (e.strongs_def && e.strongs_def.toLowerCase().includes(qLow))
          ) {
            matches.push({ id, ...e });
          }
        }
      }
    };
    if (needHeb) scanDict(heb);
    if (needGrk) scanDict(grk);

    if (exactId) {
      matches.sort((a, b) => (a.id === exactId ? -1 : b.id === exactId ? 1 : a.id.localeCompare(b.id)));
    } else if (qLow) {
      matches.sort((a, b) => (b.total_occurrences || 0) - (a.total_occurrences || 0));
    }

    if (sumEl) sumEl.textContent = `${fmtNum(matches.length)} entries`;
    if (matches.length === 0) {
      listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No Strong\'s entries matched</div><p class="hub-empty-sub">Search by Strong\'s number (e.g. H216, G26, G4102), transliteration (agape, pistis), or KJV English word.</p></div>';
      return;
    }

    const slice = matches.slice(0, 80);
    listEl.innerHTML = slice.map(e => `
      <button class="carol-row ref-list-row" data-sid="${escapeHtml(e.id)}" type="button">
        <div class="carol-row-main">
          <div class="ref-row-head">
            <span class="ref-id-badge">${escapeHtml(e.id)}</span>
            <span class="ref-lemma-sm">${escapeHtml(e.lemma || '')}</span>
            <span class="ref-translit-sm">${escapeHtml(e.transliteration || '')}</span>
          </div>
          <div class="carol-row-preview">${escapeHtml(e.strongs_def || e.kjv_usage || '')}</div>
        </div>
        <div class="carol-row-side">
          <span class="carol-src-tag">${escapeHtml(e.language)}</span>
          <span class="carol-stanza-cnt">${fmtNum(e.total_occurrences)}&times;</span>
        </div>
      </button>`).join('') +
      (matches.length > 80 ? `<div class="ref-more-note">Showing top 80 of ${fmtNum(matches.length)} matches — type more letters or an exact Strong's ID (e.g. H2580, G4102) to narrow.</div>` : '');

    listEl.querySelectorAll('[data-sid]').forEach(btn => {
      btn.addEventListener('click', () => showStrongsDetail(btn.dataset.sid));
    });
  } catch (err) {
    listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load Strong's lexicon</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
  }
}

export async function showStrongsDetail(rawId, hintWord = '') {
  const pane = $('strongsDetailPane');
  if (!pane) return;
  $('strongsListPane')?.classList.add('hidden');
  pane.classList.remove('hidden');
  if ($('btnStrongsBack')) $('btnStrongsBack').innerHTML = "&larr; strong's";
  if ($('strongsHeaderTitle')) $('strongsHeaderTitle').textContent = rawId.toUpperCase();
  pane.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Loading lexicon entry&hellip;</div></div>';

  try {
    const entry = await lookupStrongs(rawId);
    if (!entry) {
      pane.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Entry ${escapeHtml(rawId)} not found</div></div>`;
      return;
    }
    state.activeStrongsId = entry.id;
    if ($('strongsHeaderTitle')) $('strongsHeaderTitle').textContent = `${entry.id} • ${entry.language.toLowerCase()}`;
    if ($('strongsSummary')) $('strongsSummary').textContent = `${fmtNum(entry.total_occurrences)} KJV occurrences`;

    // Cross-link Strong's ID references inside strongs_def (e.g. H1234 / G4102)
    const defLinked = escapeHtml(entry.strongs_def || '').replace(/\b([HG]\d{1,4})\b/g,
      '<button class="ref-inline-link" data-sid="$1" type="button">$1</button>');

    const firstWordGuess = hintWord || (entry.kjv_usage || '').replace(/[^A-Za-z\s-]/g, ' ').trim().split(/\s+/)[0] || '';

    pane.innerHTML = `
      <article class="ref-detail-article">
        <div class="ref-detail-hero">
          <div class="ref-detail-id-row">
            <span class="ref-id-badge ref-id-lg">${escapeHtml(entry.id)}</span>
            <span class="ref-meta-pill">${escapeHtml(entry.language)}</span>
            <span class="ref-occ-pill">${fmtNum(entry.total_occurrences)}&times; in KJV</span>
          </div>
          <div class="ref-detail-lemma">${escapeHtml(entry.lemma || '')}</div>
          <div class="ref-detail-phonetic">
            ${entry.transliteration ? `<span><strong>Transliteration:</strong> ${escapeHtml(entry.transliteration)}</span>` : ''}
            ${entry.pronunciation ? `<span><strong>Pronunciation:</strong> ${escapeHtml(entry.pronunciation)}</span>` : ''}
          </div>
        </div>

        <section class="ref-detail-box">
          <div class="ref-detail-kicker">STRONG'S 1890 DEFINITION (VERBATIM)</div>
          <div class="ref-detail-body">${defLinked || '<em>No definition text</em>'}</div>
        </section>

        <section class="ref-detail-box">
          <div class="ref-detail-kicker">KJV TRANSLATION USAGE (VERBATIM)</div>
          <div class="ref-detail-body">${escapeHtml(entry.kjv_usage || '—')}</div>
        </section>

        ${entry.first_mention_verse_id ? `
        <section class="ref-detail-box">
          <div class="ref-detail-kicker">FIRST MENTION IN SCRIPTURE</div>
          <div class="ref-detail-fm-row">
            <strong>${escapeHtml(entry.first_mention_osis_ref || '')}</strong>
            <button class="btn btn-sm btn-accent" data-act="jump" data-vid="${entry.first_mention_verse_id}" type="button">Read in Bible &rarr;</button>
          </div>
        </section>` : ''}

        <div class="ref-detail-actions">
          ${firstWordGuess ? `<button class="btn" data-act="webster" data-word="${escapeHtml(firstWordGuess)}" type="button">Webster 1828: ${escapeHtml(firstWordGuess)}</button>` : ''}
          <button class="btn" data-act="fmstrongs" data-sid="${escapeHtml(entry.id)}" type="button">First Mentions</button>
        </div>

        <div class="carol-reader-source">
          <strong>Source:</strong> James Strong, <em>Exhaustive Concordance of the Bible</em> (1890/1894), Open Scriptures XML/JSON (CC-BY-SA 3.0). Zero alterations.
        </div>
      </article>`;

    pane.querySelectorAll('.ref-inline-link').forEach(btn => {
      btn.addEventListener('click', () => showStrongsDetail(btn.dataset.sid));
    });
    wireRefCardActions(pane);
    if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
    if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
  } catch (err) {
    pane.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load ${escapeHtml(rawId)}</div><p class="hub-empty-sub">${escapeHtml(err?.message || '')}</p></div>`;
  }
}

// =========================================================================
// 2. NOAH WEBSTER'S 1828 DICTIONARY VIEW
// =========================================================================
export async function openWebsterView(opts = {}) {
  state.activeWebsterHeadword = null;
  if (opts.word) {
    const found = await lookupWebsterWord(opts.word);
    if (found) {
      state.websterLetter = found.headword[0] || 'A';
      state.websterQuery = found.headword;
      if ($('edtWebsterSearch')) $('edtWebsterSearch').value = found.headword;
      syncWebsterAlpha();
      await showWebsterDetail(found.headword, found.entries);
      return;
    }
    const clean = String(opts.word).trim();
    const ch = clean.toUpperCase().replace(/[^A-Z]/g, '')[0];
    if (ch) state.websterLetter = ch;
    state.websterQuery = clean;
    if ($('edtWebsterSearch')) $('edtWebsterSearch').value = clean;
  }
  syncWebsterAlpha();
  $('websterDetailPane')?.classList.add('hidden');
  $('websterListPane')?.classList.remove('hidden');
  if ($('btnWebsterBack')) $('btnWebsterBack').innerHTML = '&larr; resources';
  if ($('websterHeaderTitle')) $('websterHeaderTitle').textContent = "webster's 1828";
  await renderWebsterList();
}

async function renderWebsterList() {
  const listEl = $('websterList');
  const sumEl = $('websterSummary');
  if (!listEl) return;

  listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Loading 1828 letter "${escapeHtml(state.websterLetter)}"&hellip;</div></div>`;
  try {
    const shard = await loadWebsterShard(state.websterLetter);
    const allKeys = Object.keys(shard);
    const qUp = state.websterQuery.trim().toUpperCase();
    let matched = allKeys;
    if (qUp) {
      const cands = new Set(websterCandidates(qUp));
      matched = allKeys.filter(k => k.startsWith(qUp) || cands.has(k) || k.includes(qUp));
      matched.sort((a, b) => {
        const aExact = a === qUp || cands.has(a) ? 0 : (a.startsWith(qUp) ? 1 : 2);
        const bExact = b === qUp || cands.has(b) ? 0 : (b.startsWith(qUp) ? 1 : 2);
        return (aExact - bExact) || (a.length - b.length) || a.localeCompare(b);
      });
    }

    if (sumEl) sumEl.textContent = `${fmtNum(matched.length)} headwords (${state.websterLetter})`;
    if (matched.length === 0) {
      listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">No 1828 headword matched "${escapeHtml(state.websterQuery)}"</div><p class="hub-empty-sub">Try a root spelling (e.g. GRACE, FAITH, LOVE, LAW, SHOW, BASIN).</p></div>`;
      return;
    }

    const slice = matched.slice(0, 80);
    listEl.innerHTML = slice.map(hw => {
      const entries = shard[hw];
      const posList = entries.map(e => e.part_of_speech).filter(Boolean).join(', ');
      const preview = entries[0]?.definitions?.[0] || entries[0]?.etymology || '';
      const defCount = entries.reduce((sum, e) => sum + (e.definitions?.length || 0), 0);
      return `
        <button class="carol-row ref-list-row" data-whw="${escapeHtml(hw)}" type="button">
          <div class="carol-row-main">
            <div class="ref-row-head">
              <span class="carol-row-title">${escapeHtml(hw)}</span>
              ${posList ? `<span class="ref-pos-tag">${escapeHtml(posList)}</span>` : ''}
            </div>
            <div class="carol-row-preview">${escapeHtml(preview)}</div>
          </div>
          <div class="carol-row-side">
            <span class="carol-stanza-cnt">${defCount} def${defCount === 1 ? '' : 's'}</span>
          </div>
        </button>`;
    }).join('') +
    (matched.length > 80 ? `<div class="ref-more-note">Showing first 80 of ${fmtNum(matched.length)} headwords in "${state.websterLetter}" — type in Search to filter instantly.</div>` : '');

    listEl.querySelectorAll('[data-whw]').forEach(btn => {
      btn.addEventListener('click', () => showWebsterDetail(btn.dataset.whw, shard[btn.dataset.whw]));
    });
  } catch (err) {
    listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load Webster's 1828 shard</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
  }
}

async function showWebsterDetail(headword, entries) {
  const pane = $('websterDetailPane');
  if (!pane) return;
  state.activeWebsterHeadword = headword;
  $('websterListPane')?.classList.add('hidden');
  pane.classList.remove('hidden');
  if ($('btnWebsterBack')) $('btnWebsterBack').innerHTML = '&larr; dictionary';
  if ($('websterHeaderTitle')) $('websterHeaderTitle').textContent = headword.toLowerCase();
  const totalDefs = entries.reduce((sum, e) => sum + (e.definitions?.length || 0), 0);
  if ($('websterSummary')) $('websterSummary').textContent = `${totalDefs} verbatim 1828 sense${totalDefs === 1 ? '' : 's'}`;

  const entriesHtml = entries.map(e => `
    <section class="ref-detail-box">
      <div class="ref-web-head">
        <span class="ref-web-hw">${escapeHtml(e.display_word || headword)}</span>
        ${e.part_of_speech ? `<span class="ref-pos-tag">${escapeHtml(e.part_of_speech)}</span>` : ''}
      </div>
      ${e.etymology ? `<div class="ref-web-etym">[${escapeHtml(e.etymology)}]</div>` : ''}
      <div class="ref-web-defs">
        ${(e.definitions || []).map(d => `<p class="ref-web-def">${escapeHtml(d)}</p>`).join('') || '<p class="ref-web-def"><em>See cross-referenced entry.</em></p>'}
      </div>
    </section>`).join('');

  pane.innerHTML = `
    <article class="ref-detail-article">
      <div id="websterFmSlot"></div>
      ${entriesHtml}
      <div class="carol-reader-source">
        <strong>Source:</strong> Noah Webster, LL.D., <em>An American Dictionary of the English Language</em> (1828, Public Domain). Preserved verbatim with original spelling and Scripture citations.
      </div>
    </article>`;

  if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
  if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;

  // Populate KJV First Mention cross-link asynchronously so 1828 definitions paint in 0ms
  try {
    await loadFirstMentionsEnglish();
    if (state.activeWebsterHeadword !== headword) return;
    const fmMatch = cache.fmEngByTerm?.get(headword.toLowerCase()) || null;
    const slot = $('websterFmSlot');
    if (fmMatch && slot) {
      slot.innerHTML = `
        <div class="ref-detail-box ref-fm-callout">
          <div class="ref-detail-kicker">KJV SCRIPTURE CROSS-LINK</div>
          <div class="ref-detail-fm-row">
            <span>First Mention: <strong>${escapeHtml(fmMatch[6])}</strong> (${fmtNum(fmMatch[7])}&times; in KJV)</span>
            <div class="ref-card-actions">
              <button class="btn btn-sm btn-accent" data-act="jump" data-vid="${fmMatch[5]}" type="button">Read ${escapeHtml(fmMatch[6])}</button>
              ${fmMatch[2] ? `<button class="btn btn-sm" data-act="detail" data-sid="${escapeHtml(fmMatch[2])}" type="button">Strong's ${escapeHtml(fmMatch[2])}</button>` : ''}
            </div>
          </div>
        </div>`;
      wireRefCardActions(slot);
    }
  } catch {
    // Non-fatal if offline and English first-mentions not yet cached
  }
}

// =========================================================================
// 3. FIRST MENTIONS & EASTON'S 1897 INDEX VIEW
// =========================================================================
export async function openFirstMentionsView(opts = {}) {
  if (opts.mode) state.fmMode = opts.mode;
  if (opts.query !== undefined) {
    state.fmQuery = opts.query;
    if ($('edtFmSearch')) $('edtFmSearch').value = opts.query;
  }
  syncFmChips();
  await renderFirstMentionsList();
}

async function renderFirstMentionsList() {
  const listEl = $('firstMentionsList');
  const sumEl = $('firstMentionsSummary');
  if (!listEl) return;

  listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Loading First Mentions index&hellip;</div></div>';
  const q = state.fmQuery.trim().toLowerCase();

  try {
    if (state.fmMode === 'theological') {
      const all = await loadFirstMentionsTheological();
      let filtered = all;
      if (q) {
        filtered = all.filter(r =>
          r.term.includes(q) ||
          (r.display_term && r.display_term.toLowerCase().includes(q)) ||
          (r.strongs_id && r.strongs_id.toLowerCase() === q) ||
          (r.first_osis_ref && r.first_osis_ref.toLowerCase().includes(q))
        );
        filtered.sort((a, b) => {
          const aEx = a.term === q ? 0 : (a.term.startsWith(q) ? 1 : 2);
          const bEx = b.term === q ? 0 : (b.term.startsWith(q) ? 1 : 2);
          return (aEx - bEx) || (a.first_verse_id - b.first_verse_id);
        });
      }
      if (sumEl) sumEl.textContent = `${fmtNum(filtered.length)} theological & Easton terms`;
      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No theological terms matched</div><p class="hub-empty-sub">Try switching to English KJV Words or Strong\'s Lemmas above.</p></div>';
        return;
      }

      const slice = filtered.slice(0, 60);
      listEl.innerHTML = slice.map(r => {
        const eastonShort = r.easton_summary
          ? (r.easton_summary.length > 340 ? `${r.easton_summary.slice(0, 340).trim()}…` : r.easton_summary)
          : '';
        return `
          <article class="ref-card">
            <div class="ref-card-head">
              <div class="ref-card-title-row">
                <span class="ref-fm-term">${escapeHtml(r.display_term)}</span>
                ${r.strongs_id ? `<span class="ref-id-badge">${escapeHtml(r.strongs_id)}</span>` : ''}
              </div>
              <span class="ref-meta-pill">${escapeHtml(r.first_osis_ref)} &bull; ${fmtNum(r.total_kjv_count)}&times;</span>
            </div>
            <div class="sv-quote">&ldquo;${escapeHtml(r.first_verse_context)}&rdquo;</div>
            ${eastonShort ? `<div class="ref-easton-box"><span class="ref-easton-lbl">Easton 1897:</span> ${escapeHtml(eastonShort)}</div>` : ''}
            <div class="ref-card-actions">
              <button class="btn btn-sm btn-accent" data-act="jump" data-vid="${r.first_verse_id}" type="button">Read ${escapeHtml(r.first_osis_ref)}</button>
              ${r.strongs_id ? `<button class="btn btn-sm" data-act="detail" data-sid="${escapeHtml(r.strongs_id)}" type="button">Strong's ${escapeHtml(r.strongs_id)}</button>` : ''}
              ${r.webster_headword ? `<button class="btn btn-sm" data-act="webster" data-word="${escapeHtml(r.webster_headword)}" type="button">Webster 1828</button>` : ''}
            </div>
          </article>`;
      }).join('') +
      (filtered.length > 60 ? `<div class="ref-more-note">Showing first 60 of ${fmtNum(filtered.length)} entries — type in Search or tap an anchor chip above.</div>` : '');
      wireRefCardActions(listEl);
      return;
    }

    if (state.fmMode === 'english') {
      const all = await loadFirstMentionsEnglish();
      // Row format: [term, display, strongs, webster, major, vid, osis, count]
      let filtered = all;
      if (q) {
        filtered = all.filter(r =>
          r[0].includes(q) ||
          (r[2] && r[2].toLowerCase() === q) ||
          r[6].toLowerCase().includes(q)
        );
        filtered.sort((a, b) => {
          const aEx = a[0] === q ? 0 : (a[0].startsWith(q) ? 1 : 2);
          const bEx = b[0] === q ? 0 : (b[0].startsWith(q) ? 1 : 2);
          return (aEx - bEx) || (a[5] - b[5]);
        });
      }
      if (sumEl) sumEl.textContent = `${fmtNum(filtered.length)} KJV English words`;
      if (filtered.length === 0) {
        listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No KJV English words matched</div></div>';
        return;
      }

      const slice = filtered.slice(0, 80);
      listEl.innerHTML = slice.map(r => `
        <article class="ref-card ref-card-compact">
          <div class="ref-card-head">
            <div class="ref-card-title-row">
              <span class="ref-fm-term">${escapeHtml(r[1])}</span>
              ${r[2] ? `<span class="ref-id-badge">${escapeHtml(r[2])}</span>` : ''}
              ${r[4] ? '<span class="carol-badge-both">major</span>' : ''}
            </div>
            <span class="ref-meta-pill">${escapeHtml(r[6])} &bull; ${fmtNum(r[7])}&times;</span>
          </div>
          <div class="ref-card-actions">
            <button class="btn btn-sm btn-accent" data-act="jump" data-vid="${r[5]}" type="button">Read ${escapeHtml(r[6])}</button>
            ${r[2] ? `<button class="btn btn-sm" data-act="detail" data-sid="${escapeHtml(r[2])}" type="button">Strong's ${escapeHtml(r[2])}</button>` : ''}
            ${r[3] ? `<button class="btn btn-sm" data-act="webster" data-word="${escapeHtml(r[3])}" type="button">Webster 1828</button>` : ''}
          </div>
        </article>`).join('') +
      (filtered.length > 80 ? `<div class="ref-more-note">Showing first 80 of ${fmtNum(filtered.length)} words — type to filter across all 12,763 KJV English words.</div>` : '');
      wireRefCardActions(listEl);
      return;
    }

    // Mode: Strong's Lemmas
    const all = await loadFirstMentionsStrongs();
    // Row format: [strongs, vid, osis, webster, count]
    let filtered = all;
    if (q) {
      filtered = all.filter(r =>
        r[0].toLowerCase().includes(q) ||
        r[2].toLowerCase().includes(q) ||
        (r[3] && r[3].toLowerCase().includes(q))
      );
      filtered.sort((a, b) => {
        const aEx = a[0].toLowerCase() === q ? 0 : 1;
        const bEx = b[0].toLowerCase() === q ? 0 : 1;
        return (aEx - bEx) || (a[1] - b[1]);
      });
    }
    if (sumEl) sumEl.textContent = `${fmtNum(filtered.length)} Strong's lemmas`;
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No Strong\'s lemmas matched</div></div>';
      return;
    }

    const slice = filtered.slice(0, 80);
    listEl.innerHTML = slice.map(r => `
      <article class="ref-card ref-card-compact">
        <div class="ref-card-head">
          <div class="ref-card-title-row">
            <span class="ref-id-badge">${escapeHtml(r[0])}</span>
            ${r[3] ? `<span class="ref-translit">${escapeHtml(r[3])}</span>` : ''}
          </div>
          <span class="ref-meta-pill">${escapeHtml(r[2])} &bull; ${fmtNum(r[4])}&times;</span>
        </div>
        <div class="ref-card-actions">
          <button class="btn btn-sm btn-accent" data-act="jump" data-vid="${r[1]}" type="button">Read ${escapeHtml(r[2])}</button>
          <button class="btn btn-sm" data-act="detail" data-sid="${escapeHtml(r[0])}" type="button">Lexicon ${escapeHtml(r[0])}</button>
          ${r[3] ? `<button class="btn btn-sm" data-act="webster" data-word="${escapeHtml(r[3])}" type="button">Webster 1828</button>` : ''}
        </div>
      </article>`).join('') +
    (filtered.length > 80 ? `<div class="ref-more-note">Showing first 80 of ${fmtNum(filtered.length)} lemmas — search by ID (e.g. H216, G26) or ref (e.g. Gen.1.3).</div>` : '');
    wireRefCardActions(listEl);
  } catch (err) {
    listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load First Mentions</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
  }
}

function wireRefCardActions(container) {
  container.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'jump') {
        const vid = Number(btn.dataset.vid);
        if (Number.isInteger(vid) && vid >= 1) host.onJumpToVerse(vid - 1);
      } else if (act === 'detail') {
        host.openStrongs({ strongsId: btn.dataset.sid });
      } else if (act === 'webster') {
        host.openWebster(btn.dataset.word);
      } else if (act === 'fmstrongs') {
        host.openFirstMentions({ mode: 'strongs', query: btn.dataset.sid });
      }
    });
  });
}
