// app.js - Main UI controller for KJV Truth Web Edition.

import {
  loadSettings, saveSettings, defaultSettings, sanitizeSettings, cloneRules,
  DEFAULT_STOP_WORDS, DEFAULT_HIGHLIGHT_RULES, parseWordsText, formatWordsText
} from './settings.js?v=264';
import {
  VERSE_HIGHLIGHT_COLORS, loadSyncStore, getVerseHighlight, setVerseHighlight,
  listActiveHighlights, isBookmarked, setBookmark, listActiveBookmarks,
  isPrayerSaved, setPrayerSaved, listSavedPrayerIds,
  markChapterVisited, listChaptersRead, updateLastPosition, touchSettings,
  recordSharedVerse, removeSharedVerse, clearSharedVerses, listSharedVerses,
  exportSyncSnapshot, mergeSyncSnapshot
} from './local-store.js?v=264';
import { KJVHighlighter, escapeHtml, sanitizeHexColor } from './highlighter.js?v=264';
import { verseOfDayEntry } from './verseofday.js?v=264';
import { METRO_ACCENTS, ECOSYSTEM_MODULES, matchPhotoForVerse, getRotatedTilePhoto, getAccentTheme } from './tiles.js?v=264';

// Lazy-loaded feature modules (kept off the critical initial boot path)
let _pdfModPromise = null;
function loadPdfModule() {
  if (!_pdfModPromise) _pdfModPromise = import('./pdf-export.js?v=264');
  return _pdfModPromise;
}

let _shareModPromise = null;
let _shareMod = null;
async function loadShareModule() {
  if (_shareMod) return _shareMod;
  if (!_shareModPromise) _shareModPromise = import('./share-image.js?v=264');
  _shareMod = await _shareModPromise;
  return _shareMod;
}

let _refModPromise = null;
let _refMod = null;
async function loadReferenceModule() {
  if (_refMod) return _refMod;
  if (!_refModPromise) _refModPromise = import('./reference.js?v=264');
  _refMod = await _refModPromise;
  _refMod.initReferenceUI({
    getCurrentVerse: () => curDetail,
    onBackToHub: () => {
      if (resourcesSubView === 'strongs' && returnToPrayerId) {
        const pid = returnToPrayerId;
        returnToPrayerId = null;
        setResourcesView('prayers', { prayerId: pid });
        return;
      }
      setResourcesView('hub');
    },
    onJumpToVerse: async (vIdx) => {
      closeDesktopResourcesModal();
      await selectVerse(vIdx, true);
      if (isMobileView()) setMetroPivot('read');
    },
    openStrongs: (opts = {}) => {
      if (isMobileView()) {
        setMetroPivot('resources', { keepSubView: true });
        setResourcesView('strongs', opts);
      } else {
        openDesktopResourcesModal('strongs', opts);
      }
    },
    openWebster: (word = '') => {
      if (isMobileView()) {
        setMetroPivot('resources', { keepSubView: true });
        setResourcesView('webster', { word });
      } else {
        openDesktopResourcesModal('webster', { word });
      }
    },
    openFirstMentions: (opts = {}) => {
      if (isMobileView()) {
        setMetroPivot('resources', { keepSubView: true });
        setResourcesView('firstMentions', opts);
      } else {
        openDesktopResourcesModal('firstMentions', opts);
      }
    }
  });
  return _refMod;
}

const $ = id => document.getElementById(id);
const fmtNum = n => Number(n || 0).toLocaleString('en-US');

const SAMPLE_PREVIEW = [
  'In the beginning God created the heaven and the earth.',
  'And the Spirit of God moved upon the face of the waters.',
  'And the LORD God formed man of the dust of the ground.',
  'For God so loved the world, that he gave his only begotten Son.',
  'The grace of our Lord Jesus Christ be with you all. Amen.',
  'And the Holy Ghost descended upon him; Peter, Paul and John beheld.'
].join('\n');

// ---- Worker RPC wrapper (bulletproof error handling + async background events) ----
const workerUrl = new URL('./engine.worker.js?v=264', import.meta.url);
const worker = new Worker(workerUrl);
let rpcSeq = 1;
const rpcPending = new Map();
let workerFatalError = null;

function rejectAllPending(err) {
  workerFatalError = err;
  for (const [, p] of rpcPending) p.reject(err);
  rpcPending.clear();
}

worker.onerror = ev => {
  const msg = ev?.message || 'Could not start KJV Truth Bible engine worker.';
  rejectAllPending(new Error(msg));
};

worker.onmessageerror = () => {
  rejectAllPending(new Error('Bible engine worker message deserialization failed.'));
};

worker.onmessage = ev => {
  const msg = ev.data || {};
  if (msg.event === 'xrefsReady') {
    onXRefsReady(msg.data || {});
    return;
  }
  const { id, ok, data, error } = msg;
  const p = rpcPending.get(id);
  if (!p) return;
  rpcPending.delete(id);
  if (ok) p.resolve(data);
  else p.reject(new Error(error || 'Worker error'));
};

function callWorker(type, payload = {}, transfer = []) {
  if (workerFatalError) return Promise.reject(workerFatalError);
  return new Promise((resolve, reject) => {
    const id = rpcSeq++;
    rpcPending.set(id, { resolve, reject });
    try {
      if (transfer && transfer.length > 0) worker.postMessage({ id, type, payload }, transfer);
      else worker.postMessage({ id, type, payload });
    } catch (err) {
      rpcPending.delete(id);
      reject(err);
    }
  });
}

async function onXRefsReady(info) {
  if (!bibleMeta) return;
  bibleMeta.xrefLoaded = !!info.xrefLoaded;
  bibleMeta.xrefCount = info.xrefCount || 0;
  bibleMeta.xrefLoading = false;
  if (!info.xrefLoaded || !curDetail) return;
  try {
    const targetV = curVerse;
    const res = await callWorker('getXRefs', {
      verseIndex: targetV,
      minVotes: settings.cmpMinVotes,
      otherTestamentOnly: settings.cmpOtherTestament,
      maxResults: settings.cmpMaxResults
    });
    if (!curDetail || curDetail.verseIndex !== targetV || res.verseIndex !== curVerse) return;
    curDetail.xrefs = res.xrefs || [];
    $('cntXRefs').textContent = String(curDetail.xrefs.length);
    if (settings.activeResultTab === 'xrefs') {
      renderResultTab();
    } else if (settings.activeResultTab !== 'search') {
      const targetTab = bestCompareTab(curDetail, settings.activeResultTab);
      if (targetTab !== settings.activeResultTab) setResultTab(targetTab, false);
    }
    if (curDetail.similar && curDetail.phrases) {
      $('statusMain').textContent = `${curDetail.ref}: ${curDetail.similar.length} similar, ${curDetail.phrases.length} shared phrases, ${curDetail.xrefs.length} cross references (${curDetail.elapsedMs || 0} ms)`;
    }
    if (isMobileView()) updateStartScreenTiles();
  } catch {
    // Non-fatal: cross-references will still load on next verse selection
  }
}

// ---- Application State ----
let settings = loadSettings();
const syncStore = loadSyncStore(settings);
// Keep legacy settings arrays mirrored from the sync-ready local store
settings.savedVerses = listActiveBookmarks(syncStore);
settings.chaptersRead = listChaptersRead(syncStore);
let deferredInstallPrompt = null;
let activeSavedModalTab = 'saved';
let bibleMeta = null;           // { books, chapters, verseCount, totalTokens, xrefCount }
let curVerse = 0;
let votdVerse = -1;
let votdInfo = null;            // { ref, text } for Live Tile & Shell Backdrop
let curDetail = null;           // latest getVerseDetail response
let selectSeq = 0;              // guards against out-of-order async selectVerse calls
let pendingSelectPromise = null;
let pendingSelectVerse = -1;
let activeSearch = null;        // latest search response (when search box non-empty)
let searchTimer = null;
let firstMatchVerse = -1;
let liveTileTimers = [];
let savedFlipIdx = 0;
let sharedFlipIdx = 0;
let suppressHashSync = false;
let resourcesSubView = 'hub';       // 'hub' | 'shared' | 'carols' | 'prayers' | 'strongs' | 'webster' | 'firstMentions'
let carolsData = null;
let carolsPromise = null;
let carolSourceFilter = 'all';      // 'all' | 'pg72492' | 'pg59263'
let carolFilteredList = [];
let activeCarolId = null;
let prayersData = null;
let prayersPromise = null;
let prayerCategoryFilter = 'all';
let prayerFilteredList = [];
let activePrayerId = null;
let returnToPrayerId = null;
let prayerShareFlashTimer = null;

function bookSlug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function bookDisplayName(name) {
  return name === 'Psalm' ? 'Psalms' : String(name || '');
}

function chapterDisplayName(ci) {
  if (!bibleMeta || ci < 0 || ci >= bibleMeta.chapters.length) return '';
  const ch = bibleMeta.chapters[ci];
  const bk = bibleMeta.books[ch.book];
  return bk ? `${bk.name} ${ch.chapter}` : '';
}

function buildVerseHash(detail) {
  if (!detail || !bibleMeta) return '';
  const bk = bibleMeta.books[detail.book];
  if (!bk) return '';
  return `#/${bookSlug(bk.name)}/${detail.chapterNum}/${detail.verseNum}`;
}

function parseHashRoute(hashStr) {
  const raw = String(hashStr || '').replace(/^#\/?/, '').trim();
  if (!raw) return { pathPart: '', s: '', img: '', font: '', scrim: '', size: '' };
  const qIdx = raw.indexOf('?');
  const pathPart = (qIdx >= 0 ? raw.slice(0, qIdx) : raw).trim();
  const queryPart = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
  const params = new URLSearchParams(queryPart);
  return {
    pathPart,
    s: params.get('s') || '',
    img: params.get('img') || '',
    font: params.get('font') || '',
    scrim: params.get('scrim') || '',
    size: params.get('size') || ''
  };
}

function resolveShareRoute(sm, route) {
  if (!sm || !route || typeof route !== 'object') return null;
  if (route.photoId && sm.getSharePhotoById(route.photoId)) {
    return {
      photoId: route.photoId,
      fontId: sm.getShareFontById(route.fontId).id,
      sizeId: sm.getShareSizeById(route.sizeId).id,
      scrim: route.scrim === 'light' ? 'light' : 'dark'
    };
  }
  if (route.s) {
    const decoded = sm.decodeShareCode(route.s);
    if (decoded) return decoded;
  }
  if (route.img && sm.getSharePhotoById(route.img)) {
    return {
      photoId: route.img,
      fontId: route.font ? sm.getShareFontById(route.font).id : 'cormorant',
      sizeId: route.size ? sm.getShareSizeById(route.size).id : 'square',
      scrim: route.scrim === 'light' ? 'light' : 'dark'
    };
  }
  return null;
}

function buildShareUrl(detail, opts = {}) {
  const hash = buildVerseHash(detail);
  const origin = window.location.origin;
  if (!hash) return `${origin}${window.location.pathname}`;
  const versePath = hash.replace(/^#\//, '');
  if (_shareMod && typeof _shareMod.encodeShareCode === 'function') {
    const code = _shareMod.encodeShareCode(opts);
    return `${origin}/v/${versePath}?s=${code}`;
  }
  return `${origin}/v/${versePath}`;
}

function hashToRefString(hashStr) {
  const { pathPart } = parseHashRoute(hashStr);
  if (!pathPart || pathPart.length > 120) return '';
  const parts = pathPart.split('/').filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return '';
  let decodedBook = '';
  try {
    decodedBook = decodeURIComponent(parts[0]);
  } catch {
    return '';
  }
  const bookPart = decodedBook.replace(/-/g, ' ').trim();
  if (!bookPart || !/^[1-9]\d{0,2}$/.test(parts[1])) return '';
  if (parts[2] && !/^[1-9]\d{0,2}$/.test(parts[2])) return '';
  const chapNum = Number(parts[1]);
  const verseNum = parts[2] ? Number(parts[2]) : 1;
  return `${bookPart} ${chapNum}:${verseNum}`;
}

async function resolveHashVerse(hashStr) {
  const ref = hashToRefString(hashStr);
  if (!ref) return -1;
  const res = await callWorker('parseRef', { ref });
  return res.verseIndex;
}

function describeInvalidHashRef(hashStr, fallbackRef = '') {
  const { pathPart } = parseHashRoute(hashStr);
  if (!pathPart) return '';
  const parts = pathPart.split('/').filter(Boolean);
  let rawDisplay = hashToRefString(hashStr);
  if (!rawDisplay) {
    try { rawDisplay = decodeURIComponent(pathPart); } catch { rawDisplay = pathPart; }
  }
  const fallbackNote = fallbackRef ? ` Showing ${fallbackRef} instead.` : '';
  if (parts.length >= 2 && bibleMeta?.books) {
    let bookRaw = parts[0];
    try { bookRaw = decodeURIComponent(bookRaw); } catch {}
    const bookNorm = bookRaw.replace(/-/g, ' ').trim().toLowerCase();
    const chapNum = parseInt(parts[1], 10);
    const verseNum = parts[2] ? parseInt(parts[2], 10) : 1;
    const bk = bibleMeta.books.find(b =>
      b.name.toLowerCase() === bookNorm ||
      bookDisplayName(b.name).toLowerCase() === bookNorm ||
      bookSlug(b.name) === parts[0].toLowerCase()
    );
    if (bk) {
      const label = `${bookDisplayName(bk.name)} ${parts[1]}${parts[2] ? ':' + parts[2] : ''}`;
      if (!Number.isFinite(chapNum) || chapNum < 1 || chapNum > bk.chapterCount) {
        return `"${label}" is not a verse in the King James Bible (${bookDisplayName(bk.name)} has ${bk.chapterCount} chapter${bk.chapterCount === 1 ? '' : 's'}).${fallbackNote}`;
      }
      const ch = bibleMeta.chapters[bk.firstChapterIndex + chapNum - 1];
      const vCount = ch ? (ch.verseCount || (ch.lastVerse - ch.firstVerse + 1)) : 0;
      if (ch && (!Number.isFinite(verseNum) || verseNum < 1 || verseNum > vCount)) {
        return `"${label}" is not a verse in the King James Bible (${bookDisplayName(bk.name)} ${chapNum} has ${vCount} verse${vCount === 1 ? '' : 's'}).${fallbackNote}`;
      }
    }
  }
  return `"${rawDisplay}" is not a valid verse link in the King James Bible.${fallbackNote}`;
}

function clampFontSize(val) {
  const n = Math.round(Number(val));
  return Number.isFinite(n) ? Math.max(11, Math.min(28, n)) : 15;
}

function openBookPicker() {
  if (!bibleMeta) return;
  const curBook = curDetail ? curDetail.book : 0;
  const curChap = curDetail ? curDetail.chapterNum : 1;
  const renderBooks = (hostId, startIdx, endIdx) => {
    const host = $(hostId);
    if (!host) return;
    host.innerHTML = bibleMeta.books.slice(startIdx, endIdx).map((bk, offset) => {
      const bi = startIdx + offset;
      return `<button class="picker-book-btn${bi === curBook ? ' active' : ''}" data-bi="${bi}" type="button">${escapeHtml(bookDisplayName(bk.name))}</button>`;
    }).join('');
    host.querySelectorAll('.picker-book-btn').forEach(btn => {
      btn.addEventListener('click', () => showBookChapters(Number(btn.dataset.bi)));
    });
  };
  const showBookChapters = bi => {
    const bk = bibleMeta.books[bi];
    if (!bk) return;
    $('pickerBookName').textContent = bookDisplayName(bk.name);
    const grid = $('pickerChapGrid');
    let html = '';
    for (let c = 1; c <= bk.chapterCount; c++) {
      const isCur = bi === curBook && c === curChap;
      html += `<button class="picker-chap-btn${isCur ? ' active' : ''}" data-ci="${bk.firstChapterIndex + c - 1}" type="button">${c}</button>`;
    }
    grid.innerHTML = html;
    grid.querySelectorAll('.picker-chap-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ci = Number(btn.dataset.ci);
        $('pickerModal').classList.add('hidden');
        closeStartScreen();
        await selectVerse(bibleMeta.chapters[ci].firstVerse, true);
        if (isMobileView()) setMetroPivot('read');
      });
    });
    $('pickerBooksView').classList.add('hidden');
    $('pickerChapsView').classList.remove('hidden');
  };
  renderBooks('pickerOTGrid', 0, 39);
  renderBooks('pickerNTGrid', 39, bibleMeta.books.length);
  $('pickerBooksView').classList.remove('hidden');
  $('pickerChapsView').classList.add('hidden');
  showModal('pickerModal');
}

// Highlighters
const hlReader = new KJVHighlighter();
const hlCompare = new KJVHighlighter();
const hlSearch = new KJVHighlighter();
const hlPreview = new KJVHighlighter();

// Table sort state
const sortState = {
  verseWords: { col: null, desc: false },
  books: { col: 'book', desc: false },
  chapters: { col: 'chapterIndex', desc: false },
  numbers: { col: null, desc: false }
};

const METRO_PIVOTS = ['start', 'read', 'bible', 'compare', 'words', 'search', 'counts', 'numbers', 'resources'];
const MODAL_IDS = [
  'settingsModal', 'savedModal', 'themeModal', 'pickerModal', 'gotoModal',
  'shareVerseModal', 'verseImageModal', 'infoModal', 'aboutModal', 'resourcesModal'
];
const RESOURCE_SUBPAGE_IDS = ['sharedVersesView', 'carolsView', 'prayersView', 'strongsView', 'websterView', 'firstMentionsView'];

function isMobileView() {
  return window.matchMedia('(max-width: 900px)').matches;
}

function closeAllModals() {
  for (const id of MODAL_IDS) $(id)?.classList.add('hidden');
}

function showModal(id) {
  closeAllModals();
  syncMetroHeaderHeight();
  $(id)?.classList.remove('hidden');
}

function showInfoModal(title, message) {
  if ($('infoModalTitle')) $('infoModalTitle').textContent = title || 'KJV Truth';
  if ($('infoModalBody')) $('infoModalBody').textContent = message || '';
  showModal('infoModal');
}

function syncMetroHeaderHeight() {
  const hdr = $('metroHeader');
  if (hdr) {
    const h = hdr.offsetHeight;
    if (h > 0) document.documentElement.style.setProperty('--metro-header-h', `${h}px`);
  }
  const ab = $('metroAppBar');
  if (ab && isMobileView() && getComputedStyle(ab).display !== 'none') {
    const abH = ab.offsetHeight;
    if (abH > 0) document.documentElement.style.setProperty('--metro-appbar-h', `${abH}px`);
  } else {
    document.documentElement.style.setProperty('--metro-appbar-h', '0px');
  }
}

function bestCompareTab(detail, preferred = 'similar') {
  const order = ['similar', 'phrases', 'xrefs'];
  const pref = order.includes(preferred) ? preferred : 'similar';
  if (!detail) return pref;
  if ((detail[pref] || []).length > 0) return pref;
  for (const t of order) {
    if ((detail[t] || []).length > 0) return t;
  }
  return pref;
}

function syncMetroAppBarMode() {
  const isPrayerBar = isMobileView()
    && document.body.dataset.pivot === 'resources'
    && resourcesSubView === 'prayers'
    && Boolean(activePrayerId);
  const mode = isPrayerBar ? 'prayer' : 'bible';
  document.body.dataset.appbarMode = mode;
  const ab = $('metroAppBar');
  if (ab) ab.dataset.mode = mode;
  if (isPrayerBar) {
    const list = prayerFilteredList.length > 0 ? prayerFilteredList : (prayersData?.prayers || []);
    const idx = list.findIndex(p => p.id === activePrayerId);
    if ($('btnAppBarPrayerPrev')) $('btnAppBarPrayerPrev').disabled = idx <= 0;
    if ($('btnAppBarPrayerNext')) $('btnAppBarPrayerNext').disabled = idx < 0 || idx >= list.length - 1;
    updatePrayerSavedUI();
  }
  syncMetroHeaderHeight();
}

function setMetroPivot(pivot, opts = {}) {
  const prevPivot = document.body.dataset.pivot || '';
  if (!METRO_PIVOTS.includes(pivot)) pivot = isMobileView() ? 'start' : 'read';
  if (!isMobileView() && (pivot === 'start' || pivot === 'resources')) pivot = 'read';
  if (!opts.keepModals) closeAllModals();
  document.body.dataset.pivot = pivot;
  const pivotsEl = $('metroPivots');
  pivotsEl?.querySelectorAll('.metro-pivot').forEach(btn => {
    const active = btn.dataset.pivot === pivot;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) {
      // Snap active pivot cleanly right inside the left opening padding (24px)
      const leftPad = parseFloat(getComputedStyle(pivotsEl).paddingLeft) || 0;
      pivotsEl.scrollTo({ left: Math.max(0, btn.offsetLeft - leftPad), behavior: opts.instant ? 'auto' : 'smooth' });
    }
  });
  syncMetroAppBarMode();
  if (pivot === 'start') {
    updateStartScreenTiles();
    startLiveTileLoop();
    if (curVerse >= 0 && (!curDetail || curDetail.verseIndex !== curVerse)) {
      ensureCurrentVerseSynced();
    }
  } else if (pivot === 'resources') {
    renderEcosystemTiles();
    updateResourcesTiles();
    // Remember active subpage/prayer when returning from another pivot;
    // return to the Resources Hub on a second tap while already on Resources.
    if (opts.forceHub || (prevPivot === 'resources' && !opts.keepSubView && resourcesSubView !== 'hub')) {
      setResourcesView('hub');
    } else if (resourcesSubView === 'hub') {
      setResourcesView('hub');
    } else {
      syncMetroAppBarMode();
    }
    startLiveTileLoop();
  } else if (pivot === 'read') {
    readerScrollFollowMuteUntil = Date.now() + 350;
    requestAnimationFrame(() => {
      $('readerBody')?.querySelector('.reader-verse.active')?.scrollIntoView({ block: 'center' });
    });
  } else if (pivot === 'bible') {
    requestAnimationFrame(() => {
      $('bibleTree')?.querySelector('.tree-node.selected')?.scrollIntoView({ block: 'center' });
    });
  } else if (pivot === 'search') {
    setResultTab('search', false);
    if (isMobileView()) $('edtSearch').focus();
  } else if (pivot === 'compare') {
    const needsSync = curVerse >= 0 && (!curDetail || curDetail.verseIndex !== curVerse);
    if (needsSync) {
      if (settings.activeResultTab === 'search') {
        settings.activeResultTab = 'similar';
        $('resultTabs')?.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === 'similar'));
      }
      if ($('cntSimilar')) $('cntSimilar').textContent = '…';
      if ($('cntPhrases')) $('cntPhrases').textContent = '…';
      if ($('cntXRefs')) $('cntXRefs').textContent = '…';
      const pendingRef = $('metroVerseRef')?.textContent?.trim() || 'verse';
      if ($('resultContent')) {
        $('resultContent').innerHTML = `<div class="empty-msg">Comparing ${escapeHtml(pendingRef)}…</div>`;
      }
      ensureCurrentVerseSynced();
    } else {
      const target = settings.activeResultTab === 'search'
        ? bestCompareTab(curDetail, 'similar')
        : bestCompareTab(curDetail, settings.activeResultTab);
      setResultTab(target, false);
    }
  } else if (pivot === 'words') {
    if (curVerse >= 0 && (!curDetail || curDetail.verseIndex !== curVerse)) {
      ensureCurrentVerseSynced();
    } else {
      renderVerseWords();
    }
  } else if (pivot === 'counts') {
    if (settings.activeStatsTab === 'numbers') setStatsTab('summary', false);
    if (curVerse >= 0 && (!curDetail || curDetail.verseIndex !== curVerse)) {
      ensureCurrentVerseSynced();
    }
  } else if (pivot === 'numbers') {
    setStatsTab('numbers', false);
    if (curVerse >= 0 && (!curDetail || curDetail.verseIndex !== curVerse)) {
      ensureCurrentVerseSynced();
    }
  }
}

// ---- Theme & Layout ----
function applyTheme() {
  const accentObj = getAccentTheme(settings.metroAccent);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--metro-accent', accentObj.hex);
  rootStyle.setProperty('--metro-accent-alt', accentObj.alt);
  rootStyle.setProperty('--metro-accent-soft', accentObj.soft);
  rootStyle.setProperty('--metro-accent-tint', accentObj.tint);
  settings.fontSize = clampFontSize(settings.fontSize);
  rootStyle.setProperty('--reader-font', `${settings.fontSize}px`);

  document.documentElement.classList.toggle('dark', !!settings.darkMode);
  document.body.classList.toggle('dark', !!settings.darkMode);
  document.body.classList.toggle('shell-photo', settings.shellBackdrop !== 'solid');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', settings.darkMode ? '#000000' : '#FFFFFF');

  $('btnQuickTheme').textContent = settings.darkMode ? 'Light Mode' : 'Dark Mode';
  $('statusTheme').textContent = settings.darkMode ? 'DARK' : 'LIGHT';
  if ($('btnMetroDark')) $('btnMetroDark').textContent = settings.darkMode ? 'light' : 'dark';
  if ($('tileThemeLabel')) {
    $('tileThemeLabel').textContent = `${accentObj.name} • ${settings.shellBackdrop === 'solid' ? 'Classic Solid' : 'Photo Shell'}`;
  }
  for (const h of [hlReader, hlCompare, hlSearch, hlPreview]) {
    h.darkMode = !!settings.darkMode;
    h.enabled = !!settings.highlightNames;
    h.setRules(settings.highlightRules);
  }
  syncMenusAndChecks();
  renderReader();
  renderResultTab();
  syncThemeModalState();
  syncMetroHeaderHeight();
}

// ---- Windows Phone Metro Start Screen, Saved Verses, Highlights & Reading Journey ----
function ensureUserCollections() {
  settings.savedVerses = listActiveBookmarks(syncStore);
  settings.chaptersRead = listChaptersRead(syncStore);
}

function isVerseSaved(ref) {
  return isBookmarked(syncStore, ref);
}

function updateSaveVerseButton() {
  const btn = $('btnSaveVerse');
  if (!btn || !curDetail) return;
  const saved = isVerseSaved(curDetail.ref);
  const lbl = btn.querySelector('.save-verse-lbl');
  if (lbl) lbl.textContent = saved ? 'Saved' : 'Save';
  else btn.textContent = saved ? '★ Saved' : '☆ Save';
  btn.classList.toggle('saved', saved);
  btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
}

function markChapterRead(chapterIndex) {
  if (typeof chapterIndex !== 'number' || chapterIndex < 0) return;
  if (markChapterVisited(syncStore, chapterIndex)) {
    settings.chaptersRead = listChaptersRead(syncStore);
    saveSettings(settings);
  }
}

function applyVerseHighlightDom(vIdx, color) {
  const el = $('readerBody')?.querySelector(`.reader-verse[data-v="${vIdx}"]`);
  if (!el) return;
  if (color) el.dataset.vhl = color;
  else delete el.dataset.vhl;
}

function setSavedModalTab(tabName) {
  activeSavedModalTab = tabName === 'highlights' ? 'highlights' : 'saved';
  $('savedModalTabs')?.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.svtab === activeSavedModalTab));
  $('savedCardsList')?.classList.toggle('hidden', activeSavedModalTab !== 'saved');
  $('highlightCardsList')?.classList.toggle('hidden', activeSavedModalTab !== 'highlights');
}

function openStartScreen() {
  if (!isMobileView()) return;
  setMetroPivot('start');
}

function closeStartScreen() {
  if (document.body.dataset.pivot === 'start' || document.body.dataset.pivot === 'resources') {
    setMetroPivot('read', { keepModals: true });
  }
}

function startLiveTileLoop() {
  if (liveTileTimers.length > 0) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  // Staggered independent Metro Live Tile schedules (never all flipping at once)
  const schedule = [
    { id: 'tileVotd',      delay: 3200, interval: 6800, mode: 'flip',   pivot: 'start' },
    { id: 'tileSaved',     delay: 4800, interval: 7900, mode: 'saved',  pivot: 'start' },
    { id: 'tileBible',     delay: 6400, interval: 9200, mode: 'flip',   pivot: 'start' },
    { id: 'tileJourney',   delay: 2200, interval: 7400, mode: 'peek',   pivot: 'start' },
    { id: 'tileCompare',   delay: 5600, interval: 8500, mode: 'flip',   pivot: 'start' },
    { id: 'tileSearch',    delay: 7500, interval: 9600, mode: 'flip',   pivot: 'start' },
    { id: 'tileNumbers',   delay: 4000, interval: 8800, mode: 'flip',   pivot: 'start' },
    { id: 'tileResources',  delay: 5100, interval: 8300, mode: 'flip',   pivot: 'start' },
    { id: 'tileResStrongs', delay: 2800, interval: 7600, mode: 'flip',   pivot: 'resources' },
    { id: 'tileResWebster', delay: 4400, interval: 8400, mode: 'flip',   pivot: 'resources' },
    { id: 'tileResPrayers', delay: 3600, interval: 8100, mode: 'flip',   pivot: 'resources' },
    { id: 'tileResCarols',  delay: 6100, interval: 8900, mode: 'flip',   pivot: 'resources' },
    { id: 'tileResShared',  delay: 5200, interval: 8600, mode: 'shared', pivot: 'resources' }
  ];

  const triggerTile = item => {
    const targetPivot = item.pivot || 'start';
    if (document.body.dataset.pivot !== targetPivot) return;
    if (targetPivot === 'resources' && resourcesSubView !== 'hub') return;
    const el = $(item.id);
    if (!el) return;
    if (item.mode === 'saved') {
      ensureUserCollections();
      if (settings.savedVerses.length > 0) {
        savedFlipIdx = (savedFlipIdx + 1) % settings.savedVerses.length;
        const nextRef = settings.savedVerses[savedFlipIdx];
        if ($('tileSavedBackPreview')) $('tileSavedBackPreview').textContent = `${nextRef} — tap to open saved verses`;
      }
      el.classList.toggle('flipped');
    } else if (item.mode === 'shared') {
      const shared = listSharedVerses(syncStore);
      if (shared.length > 0) {
        sharedFlipIdx = (sharedFlipIdx + 1) % shared.length;
        const rec = shared[sharedFlipIdx];
        if ($('tileResSharedBackPreview')) $('tileResSharedBackPreview').textContent = `${rec.ref} — tap to view shared history`;
      }
      el.classList.toggle('flipped');
    } else if (item.mode === 'peek') {
      if (el.classList.contains('flipped')) {
        el.classList.remove('flipped', 'peeking');
      } else {
        el.classList.add('peeking');
        setTimeout(() => {
          if (document.body.dataset.pivot !== targetPivot) return;
          el.classList.remove('peeking');
          el.classList.add('flipped');
        }, 1200);
      }
    } else {
      el.classList.toggle('flipped');
    }
  };

  for (const item of schedule) {
    const startId = setTimeout(() => {
      triggerTile(item);
      const ivId = setInterval(() => triggerTile(item), item.interval);
      liveTileTimers.push(ivId);
    }, item.delay);
    liveTileTimers.push(startId);
  }
}

function dayOfYearIndex() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

function renderEcosystemTiles() {
  if (!isMobileView()) return;
  const host = $('ecosystemTiles');
  if (!host || host.childElementCount > 0) return;
  const dayRot = dayOfYearIndex();
  host.innerHTML = ECOSYSTEM_MODULES.map((m, idx) => {
    const uiPhoto = getRotatedTilePhoto(dayRot + 5 + idx * 3);
    return `
    <div class="m-tile m-tile-med m-tile-photo m-tile-eco" data-eco="${escapeHtml(m.id)}" role="button" tabindex="0">
      <div class="m-tile-bg" style="background-image:url('${escapeHtml(uiPhoto.file)}')"></div>
      <div class="m-tile-scrim"></div>
      <div class="m-tile-content">
        <div class="m-tile-top">
          <span class="m-tile-tag">${escapeHtml(m.badge)}</span>
        </div>
        <div class="m-tile-mid">
          <div class="m-tile-sub">${escapeHtml(m.subtitle)}</div>
        </div>
        <div class="m-tile-foot">
          <span class="m-tile-label">${escapeHtml(m.title.toLowerCase())}</span>
        </div>
      </div>
    </div>`;
  }).join('');
  host.querySelectorAll('[data-eco]').forEach(el => {
    const openEco = () => {
      const mod = ECOSYSTEM_MODULES.find(x => x.id === el.dataset.eco);
      if (mod) showInfoModal(mod.title, mod.description);
    };
    el.addEventListener('click', openEco);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEco(); }
    });
  });
}

function updateStartScreenTiles() {
  if (!isMobileView()) return;
  ensureUserCollections();
  const dayRot = dayOfYearIndex();
  // 1. Verse of the Day photo & shell backdrop (rotates across all 12 UI-only TILE_PHOTOS)
  if (votdInfo) {
    const photo = getRotatedTilePhoto(dayRot);
    if ($('tileVotdBg')) $('tileVotdBg').style.backgroundImage = `url('${photo.file}')`;
    if ($('startBg')) $('startBg').style.backgroundImage = `url('${photo.file}')`;
    if ($('resourcesBg')) $('resourcesBg').style.backgroundImage = `url('${photo.file}')`;
    if ($('tileVotdMood')) $('tileVotdMood').textContent = photo.label;
    if ($('tileVotdQuote')) $('tileVotdQuote').textContent = `“${votdInfo.text}”`;
    if ($('tileVotdRef')) $('tileVotdRef').textContent = votdInfo.ref;
    if ($('tileVotdBackRef')) $('tileVotdBackRef').textContent = votdInfo.ref;
  }

  // 2. Bible Tile
  if (curDetail) {
    const biblePhoto = matchPhotoForVerse(curDetail.ref, curDetail.text, 4);
    if ($('tileBibleBg')) $('tileBibleBg').style.backgroundImage = `url('${biblePhoto.file}')`;
    if ($('tileBibleRef')) $('tileBibleRef').textContent = curDetail.ref;
    if ($('tileBibleBackRef')) $('tileBibleBackRef').textContent = curDetail.ref;
    const totalCmp = (curDetail.xrefs?.length || 0) + (curDetail.similar?.length || 0);
    if ($('tileCompareCount')) $('tileCompareCount').textContent = String(curDetail.xrefs?.length || 0);
    if ($('tileCompareSub')) {
      $('tileCompareSub').textContent = `${curDetail.ref}: ${curDetail.xrefs?.length || 0} cross-refs, ${curDetail.similar?.length || 0} similar (${totalCmp} links)`;
    }
  }

  // 3. Saved Verses Tile
  const savedCount = settings.savedVerses.length;
  if ($('tileSavedCount')) $('tileSavedCount').textContent = String(savedCount);
  const firstSaved = settings.savedVerses[0] || '';
  const savedPhoto = firstSaved
    ? matchPhotoForVerse(firstSaved, firstSaved, 8)
    : getRotatedTilePhoto(dayRot + 8);
  if ($('tileSavedBg')) $('tileSavedBg').style.backgroundImage = `url('${savedPhoto.file}')`;
  if ($('tileSavedPreview')) {
    $('tileSavedPreview').textContent = savedCount > 0
      ? `Latest: ${firstSaved}${savedCount > 1 ? ` (+${savedCount - 1} more)` : ''}`
      : 'Bookmark verses as you study';
  }

  // 4. Reading Journey Tile
  const totalChaps = bibleMeta?.chapterCount || 1189;
  const readCount = settings.chaptersRead.length;
  const pct = Math.min(100, Math.round((readCount / totalChaps) * 100));
  if ($('tileJourneyCount')) $('tileJourneyCount').textContent = `${fmtNum(readCount)} / ${fmtNum(totalChaps)}`;
  if ($('tileJourneyPct')) $('tileJourneyPct').textContent = `${pct}%`;
  if ($('tileJourneyBar')) $('tileJourneyBar').style.width = `${Math.max(readCount > 0 ? 3 : 0, pct)}%`;

  // 5. Resources Hub Tile on Start Screen (photo tile)
  const resPhoto = getRotatedTilePhoto(dayRot + 5);
  const sharedList = listSharedVerses(syncStore);
  const carolTotal = carolsData?.stats?.total || 108;
  const prayerTotal = prayersData?.stats?.total || 76;
  if ($('tileResourcesBg')) $('tileResourcesBg').style.backgroundImage = `url('${resPhoto.file}')`;
  if ($('tileResourcesCount')) $('tileResourcesCount').textContent = '7';
  if ($('tileResourcesSub')) {
    $('tileResourcesSub').textContent = "Strong's 1890 • Webster 1828 • Bible Prayers & Carols";
  }
  if ($('tileResourcesBackSub')) {
    $('tileResourcesBackSub').textContent = `14k Strong's, 61k Webster 1828, 30k First Mentions, ${prayerTotal} prayers & ${carolTotal} carols`;
  }
}

// ---- Mobile Resources Hub, Shared Verses Page & Traditional Christmas Carols ----
function formatShortDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

function updateResourcesTiles() {
  if (!isMobileView()) return;
  ensureUserCollections();
  const dayRot = dayOfYearIndex();
  const sharedList = listSharedVerses(syncStore);
  const highlights = listActiveHighlights(syncStore);
  const carolTotal = carolsData?.stats?.total || 108;
  const prayerTotal = prayersData?.stats?.total || 76;
  const soonCount = ECOSYSTEM_MODULES.length;

  const strongsPhoto = getRotatedTilePhoto(dayRot + 3);
  const websterPhoto = getRotatedTilePhoto(dayRot + 6);
  const prayersPhoto = getRotatedTilePhoto(dayRot + 4);
  const carolsPhoto = getRotatedTilePhoto(dayRot + 1);
  const sharedPhoto = getRotatedTilePhoto(dayRot + 9);
  if ($('tileResStrongsBg')) $('tileResStrongsBg').style.backgroundImage = `url('${strongsPhoto.file}')`;
  if ($('tileResWebsterBg')) $('tileResWebsterBg').style.backgroundImage = `url('${websterPhoto.file}')`;
  if ($('tileResPrayersBg')) $('tileResPrayersBg').style.backgroundImage = `url('${prayersPhoto.file}')`;
  if ($('tileResCarolsBg')) $('tileResCarolsBg').style.backgroundImage = `url('${carolsPhoto.file}')`;
  if ($('tileResSharedBg')) $('tileResSharedBg').style.backgroundImage = `url('${sharedPhoto.file}')`;
  if ($('tileResPrayersCount')) $('tileResPrayersCount').textContent = String(prayerTotal);
  if ($('tileResCarolsCount')) $('tileResCarolsCount').textContent = String(carolTotal);
  if (curDetail) {
    if ($('tileResStrongsBackRef')) $('tileResStrongsBackRef').textContent = curDetail.ref;
  }

  if ($('hubResourcesAvail')) $('hubResourcesAvail').textContent = 'Resources available: 7';
  if ($('hubResourcesStats')) {
    $('hubResourcesStats').textContent = `Strong's 1890 • Webster 1828 • First Mentions • ${prayerTotal} prayers • ${carolTotal} carols • ${soonCount} soon`;
  }

  if ($('tileResSharedCount')) $('tileResSharedCount').textContent = String(sharedList.length);
  if ($('tileResSharedPreview')) {
    $('tileResSharedPreview').textContent = sharedList.length > 0
      ? `Latest: ${sharedList[0].ref}${sharedList.length > 1 ? ` (+${sharedList.length - 1} more)` : ''}`
      : 'Every verse you have shared';
  }
  if ($('tileResSharedBackPreview')) {
    $('tileResSharedBackPreview').textContent = sharedList.length > 0
      ? `${sharedList[0].ref} — tap to view or re-share`
      : 'Share any verse to build your personal history';
  }

  const savedPlusHl = settings.savedVerses.length + highlights.length;
  if ($('tileResSavedCount')) $('tileResSavedCount').textContent = String(savedPlusHl);
  if ($('tileResSavedSub')) {
    $('tileResSavedSub').textContent = `${settings.savedVerses.length} saved • ${highlights.length} highlighted`;
  }
}

function mountResourcesSubpages(intoModal) {
  const target = intoModal ? $('resourcesModalBody') : $('resourcesScreen');
  if (!target) return;
  for (const id of RESOURCE_SUBPAGE_IDS) {
    const el = $(id);
    if (el && el.parentElement !== target) target.appendChild(el);
  }
}

function syncDesktopResourcesTabs(view) {
  $('desktopResTabs')?.querySelectorAll('.tab').forEach(btn => {
    const active = btn.dataset.restab === view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function closeDesktopResourcesModal() {
  $('resourcesModal')?.classList.add('hidden');
}

async function openDesktopResourcesModal(view = 'strongs', opts = {}) {
  const validDesktop = new Set(['strongs', 'webster', 'firstMentions', 'prayers', 'carols', 'shared']);
  const targetView = validDesktop.has(view) ? view : 'strongs';
  mountResourcesSubpages(true);
  syncDesktopResourcesTabs(targetView);
  showModal('resourcesModal');
  await setResourcesView(targetView, opts);
  if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
}

async function setResourcesView(view, opts = {}) {
  const valid = new Set(['hub', 'shared', 'carols', 'prayers', 'strongs', 'webster', 'firstMentions']);
  resourcesSubView = valid.has(view) ? view : 'hub';

  if (!isMobileView()) {
    if (resourcesSubView === 'hub') {
      closeDesktopResourcesModal();
      return;
    }
    mountResourcesSubpages(true);
    syncDesktopResourcesTabs(resourcesSubView);
    if ($('resourcesModal')?.classList.contains('hidden')) {
      showModal('resourcesModal');
    }
  } else {
    mountResourcesSubpages(false);
  }

  $('resourcesHubView')?.classList.toggle('hidden', resourcesSubView !== 'hub');
  $('sharedVersesView')?.classList.toggle('hidden', resourcesSubView !== 'shared');
  $('carolsView')?.classList.toggle('hidden', resourcesSubView !== 'carols');
  $('prayersView')?.classList.toggle('hidden', resourcesSubView !== 'prayers');
  $('strongsView')?.classList.toggle('hidden', resourcesSubView !== 'strongs');
  $('websterView')?.classList.toggle('hidden', resourcesSubView !== 'webster');
  $('firstMentionsView')?.classList.toggle('hidden', resourcesSubView !== 'firstMentions');
  if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
  if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;

  if (resourcesSubView !== 'strongs') {
    returnToPrayerId = null;
  }
  syncMetroAppBarMode();

  if (resourcesSubView === 'hub') {
    updateResourcesTiles();
  } else if (resourcesSubView === 'shared') {
    renderSharedVersesView();
  } else if (resourcesSubView === 'carols') {
    activeCarolId = null;
    $('carolsListPane')?.classList.remove('hidden');
    $('carolReaderPane')?.classList.add('hidden');
    if ($('btnCarolsBack')) $('btnCarolsBack').innerHTML = '&larr; resources';
    if ($('carolsHeaderTitle')) $('carolsHeaderTitle').textContent = 'christmas carols';
    openCarolsCollection();
  } else if (resourcesSubView === 'prayers') {
    if (opts.prayerId) {
      await openPrayersCollection(opts.prayerId);
    } else if (opts.keepPrayer && activePrayerId) {
      $('prayersListPane')?.classList.add('hidden');
      $('prayerReaderPane')?.classList.remove('hidden');
      openPrayerReader(activePrayerId);
    } else {
      activePrayerId = null;
      $('prayersListPane')?.classList.remove('hidden');
      $('prayerReaderPane')?.classList.add('hidden');
      await openPrayersCollection();
    }
  } else if (resourcesSubView === 'strongs') {
    const refMod = await loadReferenceModule();
    await refMod.openStrongsView(opts);
  } else if (resourcesSubView === 'webster') {
    const refMod = await loadReferenceModule();
    await refMod.openWebsterView(opts);
  } else if (resourcesSubView === 'firstMentions') {
    const refMod = await loadReferenceModule();
    await refMod.openFirstMentionsView(opts);
  }
  syncMetroAppBarMode();
}

async function openVerseLexiconStudy() {
  await ensureCurrentVerseSynced();
  if (!curDetail) return;
  if (isMobileView()) {
    setMetroPivot('resources', { keepSubView: true });
    await setResourcesView('strongs', { filter: 'verse', query: '' });
  } else {
    await openDesktopResourcesModal('strongs', { filter: 'verse', query: '' });
  }
}

function logCurrentVerseShare(action = 'share') {
  if (!curDetail) return;
  const code = (_shareMod && typeof _shareMod.encodeShareCode === 'function')
    ? _shareMod.encodeShareCode(shareState)
    : '';
  const photoLabel = _shareMod
    ? (_shareMod.getSharePhotoById(shareState.photoId)?.label || '')
    : '';
  recordSharedVerse(syncStore, {
    ref: curDetail.ref,
    verseIndex: curVerse,
    text: curDetail.text,
    code,
    photoLabel,
    action
  });
  updateStartScreenTiles();
  updateResourcesTiles();
  if (document.body.dataset.pivot === 'resources' && resourcesSubView === 'shared') {
    renderSharedVersesView();
  }
}

function buildUrlForSharedRecord(rec) {
  const origin = window.location.origin;
  const m = /^(.+?)\s+(\d+):(\d+)$/.exec(String(rec?.ref || '').trim());
  if (!m) return `${origin}${window.location.pathname}`;
  const versePath = `${bookSlug(m[1])}/${m[2]}/${m[3]}`;
  return rec.code ? `${origin}/v/${versePath}?s=${encodeURIComponent(rec.code)}` : `${origin}/v/${versePath}`;
}

function renderSharedVersesView() {
  const listEl = $('sharedVersesList');
  if (!listEl) return;
  const items = listSharedVerses(syncStore);
  const totalShares = items.reduce((sum, x) => sum + (Number(x.shareCount) || 1), 0);
  if ($('sharedVersesSummary')) {
    $('sharedVersesSummary').textContent = items.length > 0
      ? `${items.length} verse${items.length === 1 ? '' : 's'} (${totalShares} share${totalShares === 1 ? '' : 's'})`
      : '0 shared';
  }
  $('btnClearSharedVerses')?.classList.toggle('hidden', items.length === 0);

  if (items.length === 0) {
    listEl.innerHTML = `
      <div class="hub-empty-card">
        <div class="hub-empty-title">No shared verses yet</div>
        <p class="hub-empty-sub">Tap any verse while reading and choose <strong>share</strong> or <strong>image</strong> to build your personal list of shared verses here.</p>
        <button class="btn btn-accent" id="btnSharedGoRead" type="button">Open Bible Reader</button>
      </div>`;
    $('btnSharedGoRead')?.addEventListener('click', () => setMetroPivot('read'));
    return;
  }

  listEl.innerHTML = items.map(item => {
    const dt = formatShortDate(item.sharedAt);
    const shareCnt = Math.max(1, Math.min(9999, Number(item.shareCount) || 1));
    const timesBadge = shareCnt > 1 ? `Shared ${shareCnt}&times;` : 'Shared';
    const photoBadge = item.photoLabel ? `<span class="sv-pill">${escapeHtml(item.photoLabel)}</span>` : '';
    const quote = item.text ? `<div class="sv-quote">&ldquo;${escapeHtml(item.text)}&rdquo;</div>` : '';
    return `
      <article class="sv-card" data-svref="${escapeHtml(item.ref)}">
        <div class="sv-card-top">
          <div class="sv-ref">${escapeHtml(item.ref)}</div>
          <div class="sv-meta">${timesBadge}${dt ? ` &bull; ${escapeHtml(dt)}` : ''}</div>
        </div>
        ${quote}
        <div class="sv-card-foot">
          <div class="sv-pills">${photoBadge}</div>
          <div class="sv-actions">
            <button class="btn btn-sm" data-svact="read" type="button">Read</button>
            <button class="btn btn-sm btn-accent" data-svact="reshare" type="button">Share</button>
            <button class="btn btn-sm" data-svact="copy" type="button">Copy Link</button>
            <button class="btn btn-sm sv-del" data-svact="remove" type="button" title="Remove from history">&times;</button>
          </div>
        </div>
      </article>`;
  }).join('');

  listEl.querySelectorAll('.sv-card').forEach(card => {
    const ref = card.dataset.svref;
    const rec = items.find(x => x.ref === ref);
    if (!rec) return;
    card.querySelectorAll('[data-svact]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const act = btn.dataset.svact;
        if (act === 'remove') {
          removeSharedVerse(syncStore, ref);
          renderSharedVersesView();
          updateResourcesTiles();
          updateStartScreenTiles();
          return;
        }
        if (act === 'copy') {
          await copyTextSafe(buildUrlForSharedRecord(rec));
          btn.textContent = 'Copied!';
          setTimeout(() => { btn.textContent = 'Copy Link'; }, 1400);
          return;
        }
        let targetIdx = Number.isInteger(rec.verseIndex) && rec.verseIndex >= 0 ? rec.verseIndex : -1;
        if (targetIdx < 0 && bibleMeta) {
          const parsed = await callWorker('parseRef', { ref: rec.ref });
          targetIdx = parsed.verseIndex;
        }
        if (targetIdx >= 0) {
          await selectVerse(targetIdx, true);
          if (act === 'read') {
            setMetroPivot('read');
          } else if (act === 'reshare') {
            openShareVerseModal(rec.code ? { s: rec.code } : null);
          }
        }
      });
    });
  });
}

async function loadCarolsData() {
  if (carolsData) return carolsData;
  if (!carolsPromise) {
    const url = new URL('../data/carols.json', import.meta.url).href;
    carolsPromise = fetch(url, { credentials: 'same-origin' })
      .then(res => {
        if (!res.ok) throw new Error(`Could not load carols (${res.status})`);
        return res.json();
      })
      .then(data => {
        carolsData = data;
        return data;
      })
      .catch(err => {
        carolsPromise = null;
        throw err;
      });
  }
  return carolsPromise;
}

async function openCarolsCollection() {
  const listEl = $('carolsList');
  if (listEl && !carolsData) {
    listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Loading verified public-domain carols&hellip;</div></div>';
  }
  try {
    await loadCarolsData();
    updateResourcesTiles();
    renderCarolsList();
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load carols</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
    }
  }
}

function renderCarolsList() {
  const listEl = $('carolsList');
  if (!listEl || !carolsData) return;
  const q = ($('edtCarolSearch')?.value || '').trim().toLowerCase();
  const all = carolsData.carols || [];
  carolFilteredList = all.filter(c => {
    if (carolSourceFilter !== 'all' && c.sourceId !== carolSourceFilter) return false;
    if (!q) return true;
    if (c.title.toLowerCase().includes(q)) return true;
    if (c.subtitle && c.subtitle.toLowerCase().includes(q)) return true;
    return c.stanzas.some(st => st.some(ln => ln.toLowerCase().includes(q)));
  });

  if ($('carolsSummary')) {
    $('carolsSummary').textContent = carolFilteredList.length === all.length
      ? `${all.length} carols`
      : `${carolFilteredList.length} of ${all.length}`;
  }

  if (carolFilteredList.length === 0) {
    listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No matching carols</div><p class="hub-empty-sub">Try clearing the filter or searching another title or lyric.</p></div>';
    return;
  }

  listEl.innerHTML = carolFilteredList.map(c => {
    const st0 = (c.stanzas?.[0] || []).map(l => l.trim()).filter(l => l && !/^\d+\.?$/.test(l));
    let preview = st0[0] || '';
    if (st0.length > 1 && preview.toLowerCase().replace(/[^a-z0-9]+/g, '') === c.title.toLowerCase().replace(/[^a-z0-9]+/g, '')) {
      preview = st0[1];
    }
    const srcShort = c.sourceId === 'pg72492' ? 'Old English 1922' : '88 Favourite';
    const bothBadge = (c.alsoIn && c.alsoIn.length > 0) ? '<span class="carol-badge-both">deduped</span>' : '';
    return `
      <button class="carol-row" data-cid="${escapeHtml(c.id)}" type="button">
        <div class="carol-row-main">
          <div class="carol-row-title">${escapeHtml(c.title)}</div>
          <div class="carol-row-preview">${escapeHtml(preview)}</div>
        </div>
        <div class="carol-row-side">
          <span class="carol-src-tag">${escapeHtml(srcShort)}</span>
          ${bothBadge}
          <span class="carol-stanza-cnt">${c.stanzas.length} st.</span>
        </div>
      </button>`;
  }).join('');

  listEl.querySelectorAll('.carol-row').forEach(btn => {
    btn.addEventListener('click', () => openCarolReader(btn.dataset.cid));
  });
}

function openCarolReader(carolId) {
  if (!carolsData) return;
  const list = carolFilteredList.length > 0 ? carolFilteredList : (carolsData.carols || []);
  const idx = list.findIndex(c => c.id === carolId);
  const carol = idx >= 0 ? list[idx] : (carolsData.carols || []).find(c => c.id === carolId);
  if (!carol) return;

  activeCarolId = carol.id;
  $('carolsListPane')?.classList.add('hidden');
  $('carolReaderPane')?.classList.remove('hidden');
  if ($('btnCarolsBack')) $('btnCarolsBack').innerHTML = '&larr; carols';
  if ($('carolsHeaderTitle')) $('carolsHeaderTitle').textContent = 'carol reader';
  if ($('carolsSummary')) $('carolsSummary').textContent = `${carol.stanzas.length} stanzas`;
  if ($('carolCopyFeedback')) $('carolCopyFeedback').textContent = '';

  if ($('carolReaderTitle')) $('carolReaderTitle').textContent = carol.title;
  if ($('carolReaderSubtitle')) {
    $('carolReaderSubtitle').textContent = carol.subtitle || '';
    $('carolReaderSubtitle').classList.toggle('hidden', !carol.subtitle);
  }
  const srcObj = (carolsData.sources || []).find(s => s.id === carol.sourceId);
  if ($('carolReaderMeta')) {
    $('carolReaderMeta').textContent = `${carol.stanzas.length} stanzas • ${srcObj ? `${srcObj.year} Print Edition` : 'Public Domain'}`;
  }
  if ($('carolReaderBody')) {
    $('carolReaderBody').innerHTML = carol.stanzas.map(st =>
      `<p class="carol-stanza">${st.map(ln => escapeHtml(ln)).join('<br>')}</p>`
    ).join('');
  }
  if ($('carolReaderNote')) {
    $('carolReaderNote').textContent = carol.note ? `Historical note: ${carol.note}` : '';
    $('carolReaderNote').classList.toggle('hidden', !carol.note);
  }
  if ($('carolReaderSource')) {
    const alsoLine = (carol.alsoIn && carol.alsoIn.length > 0)
      ? `<div class="carol-src-also">Also verified in: ${escapeHtml(carol.alsoIn.join('; '))}</div>`
      : '';
    $('carolReaderSource').innerHTML = `
      <div><strong>Source:</strong> ${escapeHtml(carol.sourceRef)}</div>
      ${srcObj ? `<div>${escapeHtml(srcObj.title)} &mdash; ${escapeHtml(srcObj.publisher)} (${escapeHtml(srcObj.year)})</div>` : ''}
      ${alsoLine}
      <div class="carol-src-pd">100% Public Domain &bull; Verbatim scan-backed print transcription</div>`;
  }
  if ($('btnCarolPrev')) $('btnCarolPrev').disabled = idx <= 0;
  if ($('btnCarolNext')) $('btnCarolNext').disabled = idx < 0 || idx >= list.length - 1;
  if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
  if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
}

async function loadPrayersData() {
  if (prayersData) return prayersData;
  if (!prayersPromise) {
    const url = new URL('../data/prayers.json', import.meta.url).href;
    prayersPromise = fetch(url, { credentials: 'same-origin' })
      .then(res => {
        if (!res.ok) throw new Error(`Could not load prayers (${res.status})`);
        return res.json();
      })
      .then(data => {
        prayersData = data;
        return data;
      })
      .catch(err => {
        prayersPromise = null;
        throw err;
      });
  }
  return prayersPromise;
}

async function openPrayersCollection(openId = null) {
  const listEl = $('prayersList');
  if (listEl && !prayersData) {
    listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">Loading Prayers of the King James Bible&hellip;</div></div>';
  }
  try {
    await loadPrayersData();
    updateResourcesTiles();
    renderPrayersList();
    if (openId) {
      openPrayerReader(openId);
    }
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="hub-empty-card"><div class="hub-empty-title">Unable to load prayers</div><p class="hub-empty-sub">${escapeHtml(err?.message || 'Offline and not yet cached.')}</p></div>`;
    }
  }
}

function prayerCategoryLabel(catId) {
  if (catId === 'saved') return 'Saved';
  const found = (prayersData?.categories || []).find(c => c.id === catId);
  return found ? found.label : catId;
}

function getActivePrayer() {
  if (!activePrayerId || !prayersData) return null;
  return (prayersData.prayers || []).find(p => p.id === activePrayerId) || null;
}

function buildPrayerShareUrl(prayer) {
  const origin = window.location.origin;
  if (!prayer) return `${origin}${window.location.pathname}`;
  const slug = bookSlug(prayer.displayBook || prayer.book);
  if (!slug || !prayer.chapter || !prayer.startVerse) return `${origin}${window.location.pathname}`;
  return `${origin}/v/${slug}/${prayer.chapter}/${prayer.startVerse}`;
}

function formatPrayerPlainText(prayer, includeUrl = false) {
  const body = (prayer.verses || []).map(v => `${v.v} ${v.text}`).join('\n');
  const footer = includeUrl
    ? `— King James Bible (Pure Cambridge Edition)\n${buildPrayerShareUrl(prayer)}`
    : '— King James Bible, Pure Cambridge Edition (kjvtruth.org)';
  return `${prayer.title} — ${prayer.ref} (KJV)\n\n${body}\n\n${footer}`;
}

function updatePrayerSavedUI() {
  const savedIds = listSavedPrayerIds(syncStore);
  const chip = $('chipPrayersSaved');
  if (chip) chip.innerHTML = `&#9733; Saved (${savedIds.length})`;

  const saved = activePrayerId ? isPrayerSaved(syncStore, activePrayerId) : false;
  const deskBtn = $('btnPrayerSave');
  if (deskBtn) {
    deskBtn.classList.toggle('saved', saved);
    deskBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    const lbl = deskBtn.querySelector('.save-prayer-lbl');
    if (lbl) lbl.textContent = saved ? 'Saved' : 'Save';
  }
  const abBtn = $('btnAppBarPrayerSave');
  if (abBtn) {
    abBtn.classList.toggle('is-saved', saved);
    abBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    abBtn.title = saved ? 'Unsave prayer' : 'Save prayer';
    const lbl = abBtn.querySelector('.metro-ab-lbl');
    if (lbl) lbl.textContent = saved ? 'saved' : 'save';
  }
}

function updatePrayersSubbar(prayer = null, idx = -1, total = 0) {
  const titleEl = $('prayersHeaderTitle');
  const sumEl = $('prayersSummary');
  const backBtn = $('btnPrayersBack');
  const resetBtn = $('btnPrayersResetFilter');
  const all = prayersData?.prayers || [];

  if (titleEl) titleEl.textContent = 'prayers of the bible';

  if (prayer) {
    if (backBtn) {
      const backName = prayerCategoryFilter === 'all'
        ? 'prayers'
        : prayerCategoryLabel(prayerCategoryFilter);
      backBtn.innerHTML = `&larr; ${escapeHtml(backName)}`;
    }
    if (sumEl) {
      const posPrefix = idx >= 0 && total > 0 ? `${idx + 1} of ${total} • ` : '';
      sumEl.textContent = `${posPrefix}${prayer.ref}`;
      sumEl.classList.toggle('is-crumb', true);
    }
    resetBtn?.classList.add('hidden');
    return;
  }

  if (backBtn) backBtn.innerHTML = '&larr; resources';
  const q = ($('edtPrayerSearch')?.value || '').trim();
  const isFiltered = prayerCategoryFilter !== 'all' || Boolean(q);
  resetBtn?.classList.toggle('hidden', !isFiltered);

  if (sumEl) {
    if (prayerCategoryFilter === 'saved') {
      const savedTotal = listSavedPrayerIds(syncStore).length;
      sumEl.textContent = q
        ? `Saved (${prayerFilteredList.length} of ${savedTotal})`
        : `Saved (${savedTotal})`;
      sumEl.classList.add('is-crumb');
    } else if (prayerCategoryFilter !== 'all') {
      const catLbl = prayerCategoryLabel(prayerCategoryFilter);
      const catTotal = all.filter(p => p.category === prayerCategoryFilter).length;
      sumEl.textContent = q
        ? `${catLbl} (${prayerFilteredList.length} of ${catTotal})`
        : `${catLbl} (${catTotal})`;
      sumEl.classList.add('is-crumb');
    } else if (q) {
      sumEl.textContent = `${prayerFilteredList.length} of ${all.length} prayers`;
      sumEl.classList.add('is-crumb');
    } else {
      sumEl.textContent = `${all.length} prayers`;
      sumEl.classList.remove('is-crumb');
    }
  }
}

function renderPrayersList() {
  const listEl = $('prayersList');
  if (!listEl || !prayersData) return;
  const q = ($('edtPrayerSearch')?.value || '').trim().toLowerCase();
  const all = prayersData.prayers || [];
  const savedSet = new Set(listSavedPrayerIds(syncStore));

  $('prayerCategoryFilters')?.querySelectorAll('[data-pcat]').forEach(b =>
    b.classList.toggle('active', b.dataset.pcat === prayerCategoryFilter)
  );
  updatePrayerSavedUI();

  prayerFilteredList = all.filter(p => {
    if (prayerCategoryFilter === 'saved' && !savedSet.has(p.id)) return false;
    if (prayerCategoryFilter !== 'all' && prayerCategoryFilter !== 'saved' && p.category !== prayerCategoryFilter) return false;
    if (!q) return true;
    if (p.title.toLowerCase().includes(q)) return true;
    if (p.speaker.toLowerCase().includes(q)) return true;
    if (p.ref.toLowerCase().includes(q)) return true;
    if ((p.themes || []).some(t => t.toLowerCase().includes(q))) return true;
    return (p.verses || []).some(v => v.text.toLowerCase().includes(q));
  });

  if (!activePrayerId) {
    updatePrayersSubbar(null);
  }

  if (prayerFilteredList.length === 0) {
    if (prayerCategoryFilter === 'saved' && !q) {
      listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No saved prayers yet</div><p class="hub-empty-sub">Open any biblical prayer and tap <strong>Save</strong> to keep it here for quick return.</p></div>';
    } else {
      listEl.innerHTML = '<div class="hub-empty-card"><div class="hub-empty-title">No matching prayers</div><p class="hub-empty-sub">Try clearing the filter or searching another speaker, theme (healing, guidance, peace), or Bible verse.</p></div>';
    }
    return;
  }

  listEl.innerHTML = prayerFilteredList.map(p => {
    const preview = p.verses?.[0]?.text || '';
    const vCount = p.verses?.length || 1;
    const catLbl = prayerCategoryLabel(p.category);
    const starHtml = savedSet.has(p.id) ? '<span class="prayer-row-star" aria-label="Saved">&#9733;</span>' : '';
    return `
      <button class="carol-row" data-pid="${escapeHtml(p.id)}" type="button">
        <div class="carol-row-main">
          <div class="carol-row-title">${starHtml}${escapeHtml(p.title)}</div>
          <div class="carol-row-preview">${escapeHtml(preview)}</div>
        </div>
        <div class="carol-row-side">
          <span class="carol-src-tag">${escapeHtml(p.ref)}</span>
          <span class="carol-stanza-cnt">${escapeHtml(catLbl)} &bull; ${vCount}v</span>
        </div>
      </button>`;
  }).join('');

  listEl.querySelectorAll('.carol-row').forEach(btn => {
    btn.addEventListener('click', () => openPrayerReader(btn.dataset.pid));
  });
}

function openPrayerReader(prayerId) {
  if (!prayersData) return;
  const list = prayerFilteredList.length > 0 ? prayerFilteredList : (prayersData.prayers || []);
  let idx = list.findIndex(p => p.id === prayerId);
  const prayer = idx >= 0 ? list[idx] : (prayersData.prayers || []).find(p => p.id === prayerId);
  if (!prayer) return;
  const navList = idx >= 0 ? list : (prayersData.prayers || []);
  if (idx < 0) idx = navList.findIndex(p => p.id === prayer.id);

  activePrayerId = prayer.id;
  $('prayersListPane')?.classList.add('hidden');
  $('prayerReaderPane')?.classList.remove('hidden');
  updatePrayersSubbar(prayer, idx, navList.length);
  if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = '';

  const vCount = prayer.verses?.length || 1;
  if ($('prayerReaderTitle')) $('prayerReaderTitle').textContent = prayer.title;
  if ($('prayerReaderSubtitle')) $('prayerReaderSubtitle').textContent = `${prayer.speaker} • ${prayer.ref} (KJV)`;
  if ($('prayerReaderMeta')) {
    $('prayerReaderMeta').textContent = `${prayerCategoryLabel(prayer.category)} • ${vCount} verse${vCount === 1 ? '' : 's'} • Pure Cambridge Edition`;
  }
  if ($('prayerReaderBody')) {
    $('prayerReaderBody').innerHTML = (prayer.verses || []).map(v =>
      `<p class="prayer-verse-line"><span class="prayer-vnum">${v.v}</span>${hlReader.highlightText(v.text)}</p>`
    ).join('');
  }
  if ($('prayerReaderThemes')) {
    $('prayerReaderThemes').innerHTML = (prayer.themes || []).map(t =>
      `<span class="prayer-theme-tag">${escapeHtml(t)}</span>`
    ).join('');
  }
  if ($('prayerReaderSource')) {
    $('prayerReaderSource').innerHTML = `
      <div><strong>Scripture:</strong> ${escapeHtml(prayer.ref)} &mdash; King James Bible (Pure Cambridge Edition)</div>
      <div class="carol-src-pd">100% Public Domain &bull; Extracted verbatim from data/KJV.txt with zero edits</div>`;
  }
  if ($('btnPrayerPrev')) $('btnPrayerPrev').disabled = idx <= 0;
  if ($('btnPrayerNext')) $('btnPrayerNext').disabled = idx < 0 || idx >= navList.length - 1;
  updatePrayerSavedUI();
  syncMetroAppBarMode();
  if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
  if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
}

function stepActivePrayer(delta) {
  if (!activePrayerId || !prayersData) return;
  const list = prayerFilteredList.length > 0 ? prayerFilteredList : (prayersData.prayers || []);
  const i = list.findIndex(p => p.id === activePrayerId);
  const nextIdx = i + delta;
  if (i >= 0 && nextIdx >= 0 && nextIdx < list.length) {
    openPrayerReader(list[nextIdx].id);
  }
}

function toggleSaveActivePrayer() {
  const prayer = getActivePrayer();
  if (!prayer) return;
  const nextSaved = !isPrayerSaved(syncStore, prayer.id);
  setPrayerSaved(syncStore, prayer.id, nextSaved);
  updatePrayerSavedUI();
  if ($('prayerCopyFeedback')) {
    $('prayerCopyFeedback').textContent = nextSaved
      ? 'Saved to your prayers.'
      : 'Removed from saved prayers.';
  }
  if ($('statusMain')) {
    $('statusMain').textContent = nextSaved
      ? `Saved prayer: ${prayer.title}`
      : `Removed saved prayer: ${prayer.title}`;
  }
}

function flashAppBarShareLabel(tempLabel) {
  const lbl = $('btnAppBarPrayerShare')?.querySelector('.metro-ab-lbl');
  if (!lbl) return;
  if (prayerShareFlashTimer) clearTimeout(prayerShareFlashTimer);
  lbl.textContent = tempLabel;
  prayerShareFlashTimer = setTimeout(() => {
    lbl.textContent = 'share';
    prayerShareFlashTimer = null;
  }, 1600);
}

async function shareActivePrayer() {
  const prayer = getActivePrayer();
  if (!prayer) return;
  const fullText = formatPrayerPlainText(prayer, true);
  const shareTitle = `${prayer.title} (${prayer.ref}) — KJV Truth`;

  if (navigator.share) {
    try {
      await navigator.share({ title: shareTitle, text: fullText });
      if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = 'Prayer shared.';
      if ($('statusMain')) $('statusMain').textContent = `Shared prayer: ${prayer.title}`;
      flashAppBarShareLabel('shared');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  try {
    await copyTextSafe(fullText);
    if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = 'Copied full prayer & link to clipboard.';
    if ($('statusMain')) $('statusMain').textContent = `Copied prayer & link: ${prayer.title}`;
    flashAppBarShareLabel('copied');
  } catch {
    if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = 'Could not access share or clipboard.';
  }
}

async function copyActivePrayer() {
  const prayer = getActivePrayer();
  if (!prayer) return;
  const fullText = formatPrayerPlainText(prayer, false);
  try {
    await copyTextSafe(fullText);
    if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = 'Copied prayer text to clipboard.';
  } catch {
    if ($('prayerCopyFeedback')) $('prayerCopyFeedback').textContent = 'Could not access clipboard.';
  }
}

async function openActivePrayerInBible() {
  const prayer = getActivePrayer();
  if (!prayer || !Number.isInteger(prayer.firstVerseIndex)) return;
  await selectVerse(prayer.firstVerseIndex, true);
  closeDesktopResourcesModal();
  if (isMobileView()) setMetroPivot('read');
}

async function openActivePrayerInStrongs() {
  const prayer = getActivePrayer();
  if (!prayer || !Number.isInteger(prayer.firstVerseIndex)) return;
  returnToPrayerId = prayer.id;
  await selectVerse(prayer.firstVerseIndex, true);
  const opts = { filter: 'verse', query: '', backLabel: '&larr; prayer' };
  if (isMobileView()) {
    setMetroPivot('resources', { keepSubView: true });
    await setResourcesView('strongs', opts);
  } else {
    await openDesktopResourcesModal('strongs', opts);
  }
}

async function openSavedVersesModal(initialTab = null) {
  ensureUserCollections();
  const totalChaps = bibleMeta?.chapterCount || 1189;
  const readCount = settings.chaptersRead.length;
  const pct = ((readCount / totalChaps) * 100).toFixed(1);
  $('savedJourneyText').textContent = `${fmtNum(readCount)} / ${fmtNum(totalChaps)} chapters visited (${pct}%)`;
  $('savedJourneyBar').style.width = `${Math.min(100, (readCount / totalChaps) * 100)}%`;

  const highlights = listActiveHighlights(syncStore);
  if ($('cntSavedModal')) $('cntSavedModal').textContent = String(settings.savedVerses.length);
  if ($('cntHighlightsModal')) $('cntHighlightsModal').textContent = String(highlights.length);
  if (initialTab) setSavedModalTab(initialTab);
  else setSavedModalTab(activeSavedModalTab);

  // 1. Saved Verses cards
  const host = $('savedCardsList');
  if (settings.savedVerses.length === 0) {
    host.innerHTML = '<div class="empty-msg">No saved verses yet. Tap <strong>&#9734; Save</strong> in the reader (or press <strong>Ctrl+B</strong>) to save any verse to your collection.</div>';
  } else {
    const cards = await Promise.all(settings.savedVerses.map(async ref => {
      const parsed = await callWorker('parseRef', { ref });
      let text = '';
      if (parsed.verseIndex >= 0) {
        const info = await callWorker('getVerseText', { verseIndex: parsed.verseIndex });
        text = info.text || '';
      }
      const photo = matchPhotoForVerse(ref, text);
      return `
        <div class="saved-card" data-ref="${escapeHtml(ref)}" data-v="${parsed.verseIndex}" style="background-image:url('${escapeHtml(photo.file)}')">
          <div class="saved-card-ref">${escapeHtml(ref)}</div>
          <div class="saved-card-text">&ldquo;${escapeHtml(text)}&rdquo;</div>
          <div class="saved-card-actions">
            <button class="saved-card-btn" data-sact="open" type="button">Open</button>
            <button class="saved-card-btn" data-sact="copy" type="button">Copy</button>
            <button class="saved-card-btn" data-sact="remove" type="button">Remove</button>
          </div>
        </div>`;
    }));
    host.innerHTML = cards.join('');
    host.querySelectorAll('.saved-card').forEach(card => {
      const ref = card.dataset.ref;
      const vIdx = Number(card.dataset.v);
      card.addEventListener('click', async e => {
        const act = e.target?.dataset?.sact || 'open';
        if (act === 'remove') {
          e.stopPropagation();
          setBookmark(syncStore, ref, false);
          ensureUserCollections();
          saveSettings(settings);
          updateSaveVerseButton();
          updateStartScreenTiles();
          openSavedVersesModal('saved');
        } else if (act === 'copy') {
          e.stopPropagation();
          const txt = card.querySelector('.saved-card-text')?.textContent || '';
          navigator.clipboard?.writeText(`${ref} ${txt}`);
          $('statusMain').textContent = `Copied ${ref} to clipboard`;
        } else if (vIdx >= 0) {
          $('savedModal').classList.add('hidden');
          closeStartScreen();
          await selectVerse(vIdx, true);
          if (isMobileView()) setMetroPivot('read');
        }
      });
    });
  }

  // 2. Highlighted Verses cards
  const hlHost = $('highlightCardsList');
  if (hlHost) {
    if (highlights.length === 0) {
      hlHost.innerHTML = '<div class="empty-msg">No highlighted verses yet. Tap or click any verse in the reader and pick one of the 5 Metro highlight colors.</div>';
    } else {
      const colorMap = Object.fromEntries(VERSE_HIGHLIGHT_COLORS.map(c => [c.id, c]));
      const hlCards = await Promise.all(highlights.map(async h => {
        const parsed = await callWorker('parseRef', { ref: h.ref });
        let text = '';
        if (parsed.verseIndex >= 0) {
          const info = await callWorker('getVerseText', { verseIndex: parsed.verseIndex });
          text = info.text || '';
        }
        const photo = matchPhotoForVerse(h.ref, text, 2);
        const col = colorMap[h.color] || VERSE_HIGHLIGHT_COLORS[0];
        return `
          <div class="saved-card" data-ref="${escapeHtml(h.ref)}" data-v="${parsed.verseIndex}" style="background-image:url('${escapeHtml(photo.file)}');border-left:4px solid ${col.swatch}">
            <div class="saved-card-ref hl-card-badge"><span class="hl-card-dot" style="background:${col.swatch}"></span>${escapeHtml(h.ref)} &middot; ${escapeHtml(col.name)}</div>
            <div class="saved-card-text">&ldquo;${escapeHtml(text)}&rdquo;</div>
            <div class="saved-card-actions">
              <button class="saved-card-btn" data-hact="open" type="button">Open</button>
              <button class="saved-card-btn" data-hact="copy" type="button">Copy</button>
              <button class="saved-card-btn" data-hact="clear" type="button">Clear</button>
            </div>
          </div>`;
      }));
      hlHost.innerHTML = hlCards.join('');
      hlHost.querySelectorAll('.saved-card').forEach(card => {
        const ref = card.dataset.ref;
        const vIdx = Number(card.dataset.v);
        card.addEventListener('click', async e => {
          const act = e.target?.dataset?.hact || 'open';
          if (act === 'clear') {
            e.stopPropagation();
            setVerseHighlight(syncStore, ref, null);
            if (vIdx >= 0) applyVerseHighlightDom(vIdx, null);
            openSavedVersesModal('highlights');
          } else if (act === 'copy') {
            e.stopPropagation();
            const txt = card.querySelector('.saved-card-text')?.textContent || '';
            navigator.clipboard?.writeText(`${ref} ${txt}`);
            $('statusMain').textContent = `Copied ${ref} to clipboard`;
          } else if (vIdx >= 0) {
            $('savedModal').classList.add('hidden');
            closeStartScreen();
            await selectVerse(vIdx, true);
            if (isMobileView()) setMetroPivot('read');
          }
        });
      });
    }
  }
  showModal('savedModal');
}

function syncThemeModalState() {
  const grid = $('accentGrid');
  if (grid && grid.childElementCount === 0) {
    grid.innerHTML = METRO_ACCENTS.map(a => `
      <button class="accent-tile" data-accent="${a.id}" style="background:${a.hex}" type="button">${escapeHtml(a.name)}</button>
    `).join('');
    grid.querySelectorAll('.accent-tile').forEach(btn => {
      btn.addEventListener('click', () => {
        settings.metroAccent = btn.dataset.accent;
        saveSettings(settings);
        applyTheme();
      });
    });
  }
  grid?.querySelectorAll('.accent-tile').forEach(b => b.classList.toggle('active', b.dataset.accent === (settings.metroAccent || 'cobalt')));
  $('btnBackdropPhoto')?.classList.toggle('active', settings.shellBackdrop !== 'solid');
  $('btnBackdropSolid')?.classList.toggle('active', settings.shellBackdrop === 'solid');
  $('btnThemeLight')?.classList.toggle('active', !settings.darkMode);
  $('btnThemeDark')?.classList.toggle('active', !!settings.darkMode);
}

function setAboutModalTab(tabName) {
  const t = tabName === 'integrity' ? 'integrity' : 'overview';
  $('aboutModalTabs')?.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.amtab === t));
  $('aboutModalOverview')?.classList.toggle('hidden', t !== 'overview');
  $('aboutModalIntegrity')?.classList.toggle('hidden', t !== 'integrity');
}

function openAboutView(tabName = 'overview') {
  setAboutModalTab(tabName);
  showModal('aboutModal');
}

function openThemeModal() {
  syncThemeModalState();
  showModal('themeModal');
}

function applyLayout() {
  const maxSide = Math.max(220, Math.floor(window.innerWidth * 0.38));
  const maxBot = Math.max(180, Math.floor(window.innerHeight * 0.48));
  const maxReader = Math.max(260, Math.floor(window.innerHeight * 0.46));
  let readerH = settings.readerHeight;
  if (!isMobileView() && window.innerHeight >= 800 && readerH === 230) {
    readerH = 340;
  }
  $('paneTree').style.width = `${Math.max(160, Math.min(settings.treeWidth, maxSide))}px`;
  $('paneWords').style.width = `${Math.max(180, Math.min(settings.wordsPanelWidth, maxSide))}px`;
  $('paneBottom').style.height = `${Math.max(140, Math.min(settings.bottomHeight, maxBot))}px`;
  $('paneReader').style.height = `${Math.max(140, Math.min(readerH, maxReader))}px`;
  setResultTab(settings.activeResultTab || 'similar', false);
  setStatsTab(settings.activeStatsTab || 'summary', false);
}

function syncMenusAndChecks() {
  $('chkHighlightFirst').checked = !!settings.highlightFirstInTree;
  $('chkAutoExpandTree').checked = !!settings.autoExpandTree;
  $('chkExactMatch').checked = settings.mode === 'phrase';

  document.querySelectorAll('[data-toggle]').forEach(btn => {
    const key = btn.dataset.toggle;
    const chk = btn.querySelector('.chk');
    if (chk) chk.textContent = settings[key] ? '✓' : '';
  });
  document.querySelectorAll('[data-radio]').forEach(btn => {
    const [key, val] = btn.dataset.radio.split(':');
    const chk = btn.querySelector('.chk');
    if (chk) chk.textContent = settings[key] === val ? '●' : '';
  });
}

// ---- Draggable Splitters ----
function initSplitters() {
  const wire = (el, dir, onDrag) => {
    el.addEventListener('mousedown', e => {
      e.preventDefault();
      el.classList.add('dragging');
      const startX = e.clientX;
      const startY = e.clientY;
      const snap = {
        tree: $('paneTree').offsetWidth,
        words: $('paneWords').offsetWidth,
        bottom: $('paneBottom').offsetHeight,
        reader: $('paneReader').offsetHeight
      };
      const move = mv => onDrag(mv.clientX - startX, mv.clientY - startY, snap);
      const up = () => {
        el.classList.remove('dragging');
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
        saveSettings(settings);
      };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    });
  };

  wire($('splitLeft'), 'v', (dx, _dy, snap) => {
    const w = Math.max(160, Math.min(snap.tree + dx, Math.floor(window.innerWidth * 0.45)));
    settings.treeWidth = w;
    $('paneTree').style.width = `${w}px`;
  });
  wire($('splitRight'), 'v', (dx, _dy, snap) => {
    const w = Math.max(180, Math.min(snap.words - dx, Math.floor(window.innerWidth * 0.45)));
    settings.wordsPanelWidth = w;
    $('paneWords').style.width = `${w}px`;
  });
  wire($('splitBottom'), 'h', (_dx, dy, snap) => {
    const h = Math.max(140, Math.min(snap.bottom - dy, Math.floor(window.innerHeight * 0.55)));
    settings.bottomHeight = h;
    $('paneBottom').style.height = `${h}px`;
  });
  wire($('splitCenter'), 'h', (_dx, dy, snap) => {
    const maxH = Math.max(160, $('paneCenter').clientHeight - 120);
    const h = Math.max(100, Math.min(snap.reader + dy, maxH));
    settings.readerHeight = h;
    $('paneReader').style.height = `${h}px`;
  });
}

// ---- Lazy Bible Tree with Unified Windows 8.1 / Windows Phone 8.1 Metro SVG Icons ----
const expandedBooks = new Set();
const expandedChapters = new Set();
const chapterCache = new Map();

const METRO_TREE_ICONS = {
  bible: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5h6.5a2.5 2.5 0 0 1 2.5 2.5v11a2 2 0 0 0-2-2H3V5.5zm18 0h-6.5A2.5 2.5 0 0 0 12 8v11a2 2 0 0 1 2-2h7V5.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter"/></svg>',
  book: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h13v16H5V4zm3 0v16M11 8h4M11 12h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>',
  chapter: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6V3zm8 1v4h4M9 12h6M9 16h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>',
  verse: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>',
  selected: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square"/></svg>',
  hit: '<svg class="tree-metro-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.5l-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.5z" fill="currentColor"/></svg>'
};
const METRO_TWIST_SVG = '<svg class="tree-twist-metro" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5L10.5 8l-5 4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square"/></svg>';

function treeTwistHtml(hasChildren = '') {
  if (!hasChildren) return '<span class="tree-twist"></span>';
  return `<span class="tree-twist">${METRO_TWIST_SVG}</span>`;
}

function treeIconHtml(_legacyFile, metroKind) {
  return `<span class="tree-ico-metro tree-ico-${metroKind}" aria-hidden="true">${METRO_TREE_ICONS[metroKind]}</span>`;
}

function setVerseNodeIcon(el, kind) {
  const metro = el.querySelector('.tree-ico-metro');
  if (metro) {
    metro.className = `tree-ico-metro tree-ico-${kind}`;
    metro.innerHTML = METRO_TREE_ICONS[kind];
  }
}

function buildTreeRoot() {
  const host = $('bibleTree');
  host.innerHTML = '';
  if (!bibleMeta) return;

  const rootRow = document.createElement('div');
  rootRow.className = 'tree-node expanded';
  rootRow.dataset.level = '0';
  rootRow.title = `King James Bible — ${bibleMeta.bookCount} books, ${fmtNum(bibleMeta.chapterCount)} chapters, ${fmtNum(bibleMeta.verseCount)} verses, ${fmtNum(bibleMeta.totalTokens)} words`;
  rootRow.innerHTML = `${treeTwistHtml('▼')}${treeIconHtml('tree_bible_16.png', 'bible')}<span class="tree-text">King James Bible (${fmtNum(bibleMeta.verseCount)} verses)</span>`;
  host.appendChild(rootRow);

  const booksWrap = document.createElement('div');
  booksWrap.className = 'tree-children';
  host.appendChild(booksWrap);

  bibleMeta.books.forEach((bk, bi) => {
    const bRow = document.createElement('div');
    bRow.className = 'tree-node';
    bRow.dataset.level = '1';
    bRow.dataset.book = String(bi);
    bRow.innerHTML = `${treeTwistHtml('▸')}${treeIconHtml('tree_book_16.png', 'book')}<span class="tree-text">${escapeHtml(bookDisplayName(bk.name))}</span>`;
    bRow.addEventListener('mouseenter', () => { bRow.title = bookTooltip(bi); });
    bRow.addEventListener('click', () => toggleBook(bi, bRow, cWrap));

    const cWrap = document.createElement('div');
    cWrap.className = 'tree-children hidden';
    cWrap.dataset.bookChildren = String(bi);

    booksWrap.appendChild(bRow);
    booksWrap.appendChild(cWrap);
  });
}

function bookTooltip(bi) {
  const bk = bibleMeta.books[bi];
  const test = bi >= 39 ? 'New Testament' : 'Old Testament';
  let t = `${bookDisplayName(bk.name)} (${test}) — ${bk.chapterCount} chapters, ${fmtNum(bk.lastVerse - bk.firstVerse + 1)} verses, ${fmtNum(bk.tokenCount)} words`;
  if (activeSearch && !activeSearch.message && activeSearch.bookOccMap) {
    t += `\nSearch "${activeSearch.query}": ${fmtNum(activeSearch.bookOccMap[bi])} hits in ${fmtNum(activeSearch.bookVersesMap[bi])} verses`;
  }
  return t;
}

function chapterTooltip(ci) {
  const ch = bibleMeta.chapters[ci];
  const bk = bibleMeta.books[ch.book];
  let t = `${bk.name} ${ch.chapter} — ${ch.lastVerse - ch.firstVerse + 1} verses, ${fmtNum(ch.tokenCount)} words`;
  if (activeSearch && !activeSearch.message && activeSearch.chapterOccMap) {
    t += `\nSearch "${activeSearch.query}": ${fmtNum(activeSearch.chapterOccMap[ci])} hits in ${fmtNum(activeSearch.chapterVersesMap[ci])} verses`;
  }
  return t;
}

function populateBookChapters(bi, cWrap) {
  if (cWrap.childElementCount > 0) return;
  const bk = bibleMeta.books[bi];
  for (let c = 1; c <= bk.chapterCount; c++) {
    const ci = bk.firstChapterIndex + c - 1;
    const cRow = document.createElement('div');
    cRow.className = 'tree-node';
    cRow.dataset.level = '2';
    cRow.dataset.chap = String(ci);
    cRow.innerHTML = `${treeTwistHtml('▸')}${treeIconHtml('tree_chapter_16.png', 'chapter')}<span class="tree-text">Chapter ${c}</span>`;
    cRow.addEventListener('mouseenter', () => { cRow.title = chapterTooltip(ci); });
    const vWrap = document.createElement('div');
    vWrap.className = 'tree-children hidden';
    vWrap.dataset.chapChildren = String(ci);
    cRow.addEventListener('click', () => toggleChapter(ci, cRow, vWrap));
    cWrap.appendChild(cRow);
    cWrap.appendChild(vWrap);
  }
}

function toggleBook(bi, bRow, cWrap, forceExpand = false) {
  const open = forceExpand ? true : !expandedBooks.has(bi);
  if (open) {
    expandedBooks.add(bi);
    populateBookChapters(bi, cWrap);
    cWrap.classList.remove('hidden');
    bRow.classList.add('expanded');
  } else {
    expandedBooks.delete(bi);
    cWrap.classList.add('hidden');
    bRow.classList.remove('expanded');
  }
}

async function populateChapterVerses(ci, vWrap) {
  if (vWrap.childElementCount > 0) return;
  let data = chapterCache.get(ci);
  if (!data) {
    data = await callWorker('getChapter', { chapterIndex: ci });
    chapterCache.set(ci, data);
  }
  const frag = document.createDocumentFragment();
  for (const v of data.verses) {
    const row = document.createElement('div');
    row.className = 'tree-node';
    row.dataset.level = '3';
    row.dataset.verse = String(v.index);
    const shortTxt = v.text.length > 72 ? v.text.slice(0, 72) + '...' : v.text;
    row.innerHTML = `${treeTwistHtml('')}${treeIconHtml('tree_verse_16.png', 'verse')}<span class="tree-text">${v.num}  ${escapeHtml(shortTxt)}</span>`;
    row.title = `${data.ref}:${v.num}\n${v.text}`;
    row.addEventListener('click', () => {
      selectVerse(v.index, false);
      if (isMobileView()) setMetroPivot('read');
    });
    frag.appendChild(row);
  }
  vWrap.appendChild(frag);
}

async function toggleChapter(ci, cRow, vWrap, forceExpand = false) {
  const open = forceExpand ? true : !expandedChapters.has(ci);
  if (open) {
    expandedChapters.add(ci);
    await populateChapterVerses(ci, vWrap);
    vWrap.classList.remove('hidden');
    cRow.classList.add('expanded');
  } else {
    expandedChapters.delete(ci);
    vWrap.classList.add('hidden');
    cRow.classList.remove('expanded');
  }
}

async function revealVerseInTree(vIdx, scrollIntoView = true) {
  if (!bibleMeta || vIdx < 0) return null;
  // Find book & chapter containing vIdx
  let bi = 0;
  for (let i = 0; i < bibleMeta.books.length; i++) {
    if (vIdx >= bibleMeta.books[i].firstVerse && vIdx <= bibleMeta.books[i].lastVerse) { bi = i; break; }
  }
  const bk = bibleMeta.books[bi];
  let ci = bk.firstChapterIndex;
  for (let i = bk.firstChapterIndex; i < bk.firstChapterIndex + bk.chapterCount; i++) {
    if (vIdx >= bibleMeta.chapters[i].firstVerse && vIdx <= bibleMeta.chapters[i].lastVerse) { ci = i; break; }
  }
  const bRow = $('bibleTree').querySelector(`.tree-node[data-book="${bi}"]`);
  const cWrap = $('bibleTree').querySelector(`.tree-children[data-book-children="${bi}"]`);
  if (bRow && cWrap) toggleBook(bi, bRow, cWrap, true);

  const cRow = $('bibleTree').querySelector(`.tree-node[data-chap="${ci}"]`);
  const vWrap = $('bibleTree').querySelector(`.tree-children[data-chap-children="${ci}"]`);
  if (cRow && vWrap) await toggleChapter(ci, cRow, vWrap, true);

  const vRow = $('bibleTree').querySelector(`.tree-node[data-verse="${vIdx}"]`);
  if (vRow && scrollIntoView) vRow.scrollIntoView({ block: 'nearest' });
  return vRow;
}

function updateTreeNodeIcons() {
  const tree = $('bibleTree');
  tree.querySelectorAll('.tree-node.selected').forEach(el => {
    el.classList.remove('selected');
    const v = Number(el.dataset.verse);
    setVerseNodeIcon(el, (v === firstMatchVerse && settings.highlightFirstInTree) ? 'hit' : 'verse');
  });
  tree.querySelectorAll('.tree-node.first-hit').forEach(el => {
    el.classList.remove('first-hit');
    if (!el.classList.contains('selected')) setVerseNodeIcon(el, 'verse');
  });

  if (firstMatchVerse >= 0 && settings.highlightFirstInTree) {
    const hitEl = tree.querySelector(`.tree-node[data-verse="${firstMatchVerse}"]`);
    if (hitEl) {
      hitEl.classList.add('first-hit');
      setVerseNodeIcon(hitEl, 'hit');
    }
  }

  const selEl = tree.querySelector(`.tree-node[data-verse="${curVerse}"]`);
  if (selEl) {
    selEl.classList.add('selected');
    // Keep the star if selected verse IS the first search match; otherwise show pointer chevron
    setVerseNodeIcon(
      selEl,
      (curVerse === firstMatchVerse && settings.highlightFirstInTree) ? 'hit' : 'selected'
    );
  }
}

// ---- Selecting a Verse ----
function clearPendingScrollSync() {
  if (readerScrollSyncTimer) {
    clearTimeout(readerScrollSyncTimer);
    readerScrollSyncTimer = null;
  }
}

async function ensureCurrentVerseSynced(opts = {}) {
  clearPendingScrollSync();
  if (!bibleMeta || curVerse < 0) return curDetail;
  if (curDetail && curDetail.verseIndex === curVerse) return curDetail;
  if (pendingSelectPromise && pendingSelectVerse === curVerse) {
    await pendingSelectPromise;
    return curDetail;
  }
  await selectVerse(curVerse, !!opts.revealInTree, { keepReaderDom: true, ...opts });
  return curDetail;
}

async function selectVerse(vIdx, revealInTree = true, opts = {}) {
  if (!bibleMeta || vIdx < 0 || vIdx >= bibleMeta.verseCount) return;
  clearPendingScrollSync();
  const seq = ++selectSeq;
  curVerse = vIdx;
  const run = (async () => {
    const hasSearch = Boolean(activeSearch && !activeSearch.message && $('edtSearch').value.trim());

    const detail = await callWorker('getVerseDetail', {
      verseIndex: vIdx,
      compareOpt: {
        includeStopWords: settings.cmpIncludeStopWords,
        includeSupplied: settings.cmpIncludeSupplied,
        minSharedWords: settings.cmpMinShared,
        minPhraseWords: settings.cmpMinPhrase,
        maxResults: settings.cmpMaxResults,
        otherTestamentOnly: settings.cmpOtherTestament
      },
      minVotes: settings.cmpMinVotes,
      activeSearch: hasSearch ? activeSearch : null,
      computeVerseCounts: !hasSearch,
      includePossessives: settings.includePossessives
    });
    if (seq !== selectSeq) return;

    const sameRenderedChapter =
      curDetail &&
      curDetail.chapterIndex === detail.chapterIndex &&
      $('readerBody')?.querySelectorAll('.reader-verse').length > 0 &&
      ((opts.preserveReaderIfSame && curDetail.verseIndex === detail.verseIndex) || opts.keepReaderDom);

    curDetail = detail;
    settings.lastBook = detail.book;
    settings.lastChapter = detail.chapterNum;
    settings.lastVerse = detail.verseNum;
    updateLastPosition(syncStore, detail.book, detail.chapterNum, detail.verseNum);
    markChapterRead(detail.chapterIndex);
    saveSettings(settings);

    document.title = `KJV Truth - ${detail.ref}`;
    $('statusVerse').textContent = detail.ref;
    if ($('metroVerseRef')) $('metroVerseRef').textContent = detail.ref;
    if (!suppressHashSync) {
      const nextHash = buildVerseHash(detail);
      if (nextHash && window.location.hash !== nextHash) {
        try { history.pushState(null, '', nextHash); } catch {}
      }
    }
    updateSaveVerseButton();
    updateStartScreenTiles();
    $('lblVerseWords').textContent = `Words in ${detail.ref}`;
    $('lblNumbersTab').textContent = `Numbers (3 & 7) - ${detail.ref}`;
    $('cntSimilar').textContent = String(detail.similar.length);
    $('cntPhrases').textContent = String(detail.phrases.length);
    $('cntXRefs').textContent = bibleMeta.xrefLoading ? '…' : String(detail.xrefs.length);
    $('statusMain').textContent = `${detail.ref}: ${detail.similar.length} similar, ${detail.phrases.length} shared phrases, ` +
      (bibleMeta.xrefLoading ? 'loading cross references…' : `${detail.xrefs.length} cross references`) +
      ` (${detail.elapsedMs} ms)`;

    hlCompare.setSearch(detail.compareHighlightWords, true, false);
    if (!sameRenderedChapter) {
      renderReader();
    } else {
      const body = $('readerBody');
      const curAct = body?.querySelector('.reader-verse.active');
      if (curAct && Number(curAct.dataset.v) !== detail.verseIndex) {
        curAct.classList.remove('active');
        body.querySelector(`.reader-verse[data-v="${detail.verseIndex}"]`)?.classList.add('active');
      }
    }
    if (settings.activeResultTab !== 'search') {
      const targetTab = bestCompareTab(detail, settings.activeResultTab);
      if (targetTab !== settings.activeResultTab) {
        setResultTab(targetTab, false);
      } else {
        renderResultTab();
      }
    } else {
      renderResultTab();
    }
    renderVerseWords();
    renderNumbersTable(detail.numberRows);
    if (!hasSearch && detail.verseStats) renderStats(detail.verseStats);

    if (revealInTree) await revealVerseInTree(vIdx, true);
    if (seq !== selectSeq) return;
    updateTreeNodeIcons();
  })();

  pendingSelectVerse = vIdx;
  pendingSelectPromise = run;
  try {
    await run;
  } finally {
    if (pendingSelectPromise === run) {
      pendingSelectPromise = null;
      pendingSelectVerse = -1;
    }
  }
}

// ---- Long-Press & Tap Verse Share Drawer (7s auto-dismiss + stick pin) & Mobile Scroll-Follow ----
const DRAWER_AUTO_CLOSE_MS = 7000;
const DRAWER_READY_GUARD_MS = 320;
const LONG_PRESS_MS = 450;

let verseDrawerEl = null;
let verseDrawerTimer = null;
let verseDrawerCountdownInterval = null;
let verseDrawerRemoveTimer = null;
let verseDrawerReadyTimer = null;
let verseDrawerScrollRaf = 0;
let verseDrawerOpenVerse = -1;
let verseDrawerPinned = false;
let longPressSuppressClick = false;
let shareRenderSeq = 0;

// Mobile-only scroll-follow active verse state
let readerScrollFollowRaf = 0;
let readerScrollSyncTimer = null;
let readerScrollFollowMuteUntil = 0;

const shareState = {
  verseIndex: -1,
  photoId: 'autumn-river',
  fontId: 'cormorant',
  sizeId: 'square',
  scrim: 'dark',
  fontScale: 100
};

function getReaderVisibleBounds(body) {
  const bodyRect = body.getBoundingClientRect();
  let top = bodyRect.top;
  let bottom = bodyRect.bottom;
  const appBar = $('metroAppBar');
  if (appBar && getComputedStyle(appBar).display !== 'none') {
    const abRect = appBar.getBoundingClientRect();
    if (abRect.top > 0) bottom = Math.min(bottom, abRect.top);
  }
  bottom = Math.min(bottom, window.innerHeight);
  return { top, bottom };
}

function closeVerseShareDrawer(immediate = false) {
  if (verseDrawerTimer) {
    clearTimeout(verseDrawerTimer);
    verseDrawerTimer = null;
  }
  if (verseDrawerCountdownInterval) {
    clearInterval(verseDrawerCountdownInterval);
    verseDrawerCountdownInterval = null;
  }
  if (verseDrawerRemoveTimer) {
    clearTimeout(verseDrawerRemoveTimer);
    verseDrawerRemoveTimer = null;
  }
  if (verseDrawerReadyTimer) {
    clearTimeout(verseDrawerReadyTimer);
    verseDrawerReadyTimer = null;
  }
  if (verseDrawerScrollRaf) {
    cancelAnimationFrame(verseDrawerScrollRaf);
    verseDrawerScrollRaf = 0;
  }
  verseDrawerOpenVerse = -1;
  verseDrawerPinned = false;
  const el = verseDrawerEl;
  verseDrawerEl = null;
  if (!el) return;
  if (immediate) {
    el.remove();
    return;
  }
  el.classList.remove('open', 'ready');
  verseDrawerRemoveTimer = setTimeout(() => {
    el.remove();
    verseDrawerRemoveTimer = null;
  }, 260);
}

async function openCompareForCurrentVerse() {
  if (!curDetail && curVerse < 0) return;
  if (isMobileView()) {
    setMetroPivot('compare');
  } else {
    await ensureCurrentVerseSynced();
    if (!curDetail) return;
    const target = bestCompareTab(curDetail, settings.activeResultTab === 'search' ? 'similar' : settings.activeResultTab);
    setResultTab(target);
    $('paneResults')?.scrollIntoView({ block: 'nearest' });
  }
}

async function openVerseShareDrawerForVerse(vIdx, opts = {}) {
  const body = $('readerBody');
  // Preserve tapped verse's screen Y when replacing an existing drawer above it
  let anchorTop = null;
  if (opts.preserveAnchor && body) {
    const targetEl = body.querySelector(`.reader-verse[data-v="${vIdx}"]`);
    if (targetEl) anchorTop = targetEl.getBoundingClientRect().top;
  }

  clearPendingScrollSync();
  closeVerseShareDrawer(true);
  readerScrollFollowMuteUntil = Date.now() + 450;
  const needsSync = vIdx !== curVerse || !curDetail || curDetail.verseIndex !== vIdx;
  if (needsSync) {
    const keepDom = vIdx === curVerse && curDetail && $('readerBody')?.querySelector(`.reader-verse[data-v="${vIdx}"]`);
    await selectVerse(vIdx, true, keepDom ? { keepReaderDom: true } : {});
  }
  if (!curDetail || curDetail.verseIndex !== vIdx || !body) return;
  const activeEl = body.querySelector(`.reader-verse[data-v="${curVerse}"]`) || body.querySelector('.reader-verse.active');
  if (!activeEl) return;

  if (anchorTop !== null) {
    const newTop = activeEl.getBoundingClientRect().top;
    const delta = newTop - anchorTop;
    if (Math.abs(delta) > 1) body.scrollTop += delta;
  }

  const bounds = getReaderVisibleBounds(body);
  const elRect = activeEl.getBoundingClientRect();
  const drawerFullH = 176; // 164px drawer + 12px vertical margins
  const marginBottom = 8;

  // Determine whether scrolling after drawer expansion can keep the whole drawer above #metroAppBar
  const futureMaxScroll = Math.max(0, (body.scrollHeight + drawerFullH) - body.clientHeight);
  const scrollHeadroom = Math.max(0, futureMaxScroll - body.scrollTop);
  const spaceBelowAfterScroll = (bounds.bottom - marginBottom - elRect.bottom) + scrollHeadroom;
  const spaceAbove = elRect.top - bounds.top;
  const placeAbove = spaceBelowAfterScroll < drawerFullH && spaceAbove >= drawerFullH;

  const curVhl = getVerseHighlight(syncStore, curDetail.ref);
  const swatchesHtml = VERSE_HIGHLIGHT_COLORS.map(c => `
    <button class="vhl-swatch${curVhl === c.id ? ' active' : ''}" data-vhlcol="${c.id}" type="button"
            style="background:${c.swatch}" title="Highlight ${c.name}" aria-label="Highlight ${c.name}"
            aria-pressed="${curVhl === c.id ? 'true' : 'false'}"></button>`).join('');

  const drawer = document.createElement('div');
  drawer.className = `verse-share-drawer${placeAbove ? ' verse-share-drawer-above' : ''}`;
  drawer.id = 'verseShareDrawer';
  drawer.setAttribute('role', 'toolbar');
  drawer.setAttribute('aria-label', `Actions for ${curDetail.ref}`);
  drawer.innerHTML = `
    <div class="verse-share-drawer-timer" aria-hidden="true">
      <div class="verse-drawer-metro-dots"><span></span><span></span><span></span><span></span><span></span></div>
    </div>
    <div class="verse-share-drawer-inner">
      <div class="verse-share-drawer-head">
        <span class="verse-share-drawer-ref">${escapeHtml(curDetail.ref)}</span>
        <div class="verse-share-drawer-head-right">
          <span class="verse-share-drawer-hint" id="lblVerseDrawerHint">closes in <span class="verse-drawer-sec" id="lblVerseDrawerSec">7s</span></span>
          <label class="verse-drawer-stick" title="Keep share bar open">
            <input id="chkVerseDrawerStick" type="checkbox">
            <span>stick</span>
          </label>
          <button class="verse-drawer-close" id="btnVerseDrawerClose" type="button" aria-label="Close share bar" title="Close">&times;</button>
        </div>
      </div>
      <div class="verse-drawer-hl-row" role="group" aria-label="Highlight verse color">
        <span class="verse-drawer-hl-lbl">highlight</span>
        ${swatchesHtml}
        <button class="vhl-clear-btn${curVhl ? '' : ' hidden'}" id="btnVerseDrawerClearHl" type="button" title="Clear highlight">clear</button>
      </div>
      <div class="verse-share-drawer-actions verse-share-drawer-actions-4">
        <button class="verse-drawer-btn" data-dact="shareVerse" type="button">
          <svg class="verse-drawer-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="19" r="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.3 10.9l7.4-4.6M8.3 13.1l7.4 4.6" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          <span class="verse-drawer-lbl">${isMobileView() ? 'Share' : 'Share Verse'}</span>
        </button>
        <button class="verse-drawer-btn verse-drawer-btn-primary" data-dact="shareImage" type="button">
          <svg class="verse-drawer-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.5" cy="9.5" r="1.5" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
          <span class="verse-drawer-lbl">${isMobileView() ? 'Image' : 'Share Image'}</span>
        </button>
        <button class="verse-drawer-btn" data-dact="compare" type="button">
          <svg class="verse-drawer-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h11M12 4l3 3-3 3M20 17H9M12 14l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>
          <span class="verse-drawer-lbl">Compare</span>
        </button>
        <button class="verse-drawer-btn" data-dact="lexicon" type="button">
          <svg class="verse-drawer-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h6.5a2.5 2.5 0 0 1 2.5 2.5v11a2 2 0 0 0-2-2H4V5.5zm16 0h-6.5A2.5 2.5 0 0 0 11 8v11a2 2 0 0 1 2-2h7V5.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="miter"/></svg>
          <span class="verse-drawer-lbl">Lexicon</span>
        </button>
      </div>
    </div>`;

  activeEl.insertAdjacentElement(placeAbove ? 'beforebegin' : 'afterend', drawer);
  verseDrawerEl = drawer;
  verseDrawerOpenVerse = curVerse;

  // Small explicit close button on the bar itself (immediately responsive)
  drawer.querySelector('#btnVerseDrawerClose')?.addEventListener('click', e => {
    e.stopPropagation();
    closeVerseShareDrawer(false);
  });

  // Prevent accidental hits on Share Image when pressing/tapping the next verse:
  // 1) Action buttons stay inert during the slide-open animation (.ready added after 320ms)
  // 2) Pointer presses must originate on the button itself (keyboard Enter/Space has detail===0)
  let armedBtn = null;
  drawer.querySelectorAll('[data-dact]').forEach(btn => {
    const arm = () => {
      if (drawer.classList.contains('ready')) armedBtn = btn;
    };
    btn.addEventListener('pointerdown', arm);
    btn.addEventListener('touchstart', arm, { passive: true });
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (!drawer.classList.contains('ready')) return;
      if (e.detail > 0 && armedBtn !== btn) return;
      armedBtn = null;
      const act = btn.dataset.dact;
      closeVerseShareDrawer(true);
      if (act === 'shareVerse') openShareVerseModal();
      else if (act === 'shareImage') openVerseImageModal();
      else if (act === 'compare') openCompareForCurrentVerse();
      else if (act === 'lexicon') openVerseLexiconStudy();
    });
  });

  // Track drawer expansion frame-by-frame so #readerBody scrolls continuously
  // as max-height grows 0 -> 128px, ensuring zero overlap under #metroAppBar.
  const keepDrawerInView = () => {
    if (verseDrawerEl !== drawer) return;
    const vis = getReaderVisibleBounds(body);
    const dRect = drawer.getBoundingClientRect();
    if (dRect.bottom > vis.bottom - marginBottom) {
      body.scrollTop += Math.ceil(dRect.bottom - (vis.bottom - marginBottom));
    } else if (dRect.top < vis.top + 4) {
      body.scrollTop -= Math.ceil((vis.top + 4) - dRect.top);
    }
  };

  requestAnimationFrame(() => {
    if (verseDrawerEl !== drawer) return;
    drawer.classList.add('open');
    const animStart = performance.now();
    const stepScroll = now => {
      if (verseDrawerEl !== drawer) return;
      keepDrawerInView();
      if (now - animStart < 340) {
        verseDrawerScrollRaf = requestAnimationFrame(stepScroll);
      } else {
        verseDrawerScrollRaf = 0;
        // Final fallback: if drawer STILL cannot clear #metroAppBar (e.g. non-scrollable short chapter),
        // flip it cleanly above the active verse.
        const vis = getReaderVisibleBounds(body);
        const dRect = drawer.getBoundingClientRect();
        if (!placeAbove && dRect.bottom > vis.bottom - 2) {
          drawer.classList.add('verse-share-drawer-above');
          activeEl.insertAdjacentElement('beforebegin', drawer);
          keepDrawerInView();
        }
      }
    };
    verseDrawerScrollRaf = requestAnimationFrame(stepScroll);
  });

  // Arm the action buttons once the drawer slide-in has finished
  verseDrawerReadyTimer = setTimeout(() => {
    verseDrawerReadyTimer = null;
    if (verseDrawerEl === drawer) drawer.classList.add('ready');
  }, DRAWER_READY_GUARD_MS);

  // Live 7 -> 6 -> 5 -> 4 -> 3 -> 2 -> 1s countdown (or pinned via 'stick' checkbox)
  const totalSecs = Math.max(1, Math.round(DRAWER_AUTO_CLOSE_MS / 1000));
  const hintEl = drawer.querySelector('#lblVerseDrawerHint');
  const stickChk = drawer.querySelector('#chkVerseDrawerStick');
  const clearAutoClose = () => {
    if (verseDrawerTimer) {
      clearTimeout(verseDrawerTimer);
      verseDrawerTimer = null;
    }
    if (verseDrawerCountdownInterval) {
      clearInterval(verseDrawerCountdownInterval);
      verseDrawerCountdownInterval = null;
    }
  };
  const armAutoClose = () => {
    clearAutoClose();
    if (verseDrawerPinned) {
      if (hintEl) hintEl.textContent = 'pinned';
      return;
    }
    const startedAt = Date.now();
    if (hintEl) hintEl.innerHTML = `closes in <span class="verse-drawer-sec" id="lblVerseDrawerSec">${totalSecs}s</span>`;
    const secEl = drawer.querySelector('#lblVerseDrawerSec');
    verseDrawerCountdownInterval = setInterval(() => {
      if (verseDrawerEl !== drawer || verseDrawerPinned) {
        clearInterval(verseDrawerCountdownInterval);
        verseDrawerCountdownInterval = null;
        return;
      }
      const elapsedMs = Date.now() - startedAt;
      const remaining = Math.max(1, Math.ceil((DRAWER_AUTO_CLOSE_MS - elapsedMs) / 1000));
      if (secEl) secEl.textContent = `${remaining}s`;
    }, 200);
    verseDrawerTimer = setTimeout(() => {
      if (verseDrawerEl === drawer && !verseDrawerPinned) closeVerseShareDrawer(false);
    }, DRAWER_AUTO_CLOSE_MS);
  };

  drawer.querySelector('.verse-drawer-stick')?.addEventListener('click', e => e.stopPropagation());
  stickChk?.addEventListener('change', e => {
    e.stopPropagation();
    verseDrawerPinned = !!stickChk.checked;
    drawer.classList.toggle('pinned', verseDrawerPinned);
    if (verseDrawerPinned) {
      clearAutoClose();
      if (hintEl) hintEl.textContent = 'pinned';
    } else {
      armAutoClose();
    }
  });

  // Wire 5 Metro verse-highlight swatches + clear button
  const syncDrawerSwatches = nextColor => {
    drawer.querySelectorAll('.vhl-swatch').forEach(sw => {
      const on = sw.dataset.vhlcol === nextColor;
      sw.classList.toggle('active', on);
      sw.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    drawer.querySelector('#btnVerseDrawerClearHl')?.classList.toggle('hidden', !nextColor);
  };
  drawer.querySelectorAll('.vhl-swatch').forEach(sw => {
    sw.addEventListener('click', e => {
      e.stopPropagation();
      if (!curDetail) return;
      const nextColor = setVerseHighlight(syncStore, curDetail.ref, sw.dataset.vhlcol);
      applyVerseHighlightDom(curVerse, nextColor);
      syncDrawerSwatches(nextColor);
      $('statusMain').textContent = nextColor
        ? `Highlighted ${curDetail.ref} (${nextColor}) — saved on device`
        : `Cleared highlight on ${curDetail.ref}`;
      armAutoClose();
    });
  });
  drawer.querySelector('#btnVerseDrawerClearHl')?.addEventListener('click', e => {
    e.stopPropagation();
    if (!curDetail) return;
    setVerseHighlight(syncStore, curDetail.ref, null);
    applyVerseHighlightDom(curVerse, null);
    syncDrawerSwatches(null);
    $('statusMain').textContent = `Cleared highlight on ${curDetail.ref}`;
    armAutoClose();
  });

  armAutoClose();
}

function attachVerseLongPress(el, idx) {
  let pressTimer = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let fired = false;

  const cancel = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
    if (fired) {
      fired = false;
      setTimeout(() => { longPressSuppressClick = false; }, 120);
    }
  };

  const begin = (x, y) => {
    cancel();
    moved = false;
    fired = false;
    startX = x;
    startY = y;
    pressTimer = setTimeout(() => {
      pressTimer = null;
      if (moved) return;
      fired = true;
      longPressSuppressClick = true;
      openVerseShareDrawerForVerse(idx, { preserveAnchor: true });
    }, LONG_PRESS_MS);
  };

  const trackMove = (x, y) => {
    if (!pressTimer) return;
    if (Math.hypot(x - startX, y - startY) > 10) {
      moved = true;
      cancel();
    }
  };

  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { cancel(); return; }
    begin(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (e.touches.length === 1) trackMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  el.addEventListener('touchend', cancel, { passive: true });
  el.addEventListener('touchcancel', cancel, { passive: true });

  el.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    begin(e.clientX, e.clientY);
  });
  el.addEventListener('mousemove', e => trackMove(e.clientX, e.clientY));
  el.addEventListener('mouseup', cancel);
  el.addEventListener('mouseleave', cancel);

  el.addEventListener('contextmenu', e => {
    if (isMobileView() || longPressSuppressClick) {
      e.preventDefault();
    }
  });
}

function ensureShareStateForVerse(sm, overrideOpts = null) {
  if (!curDetail) return;
  const resolved = resolveShareRoute(sm, overrideOpts);
  if (resolved) {
    shareState.photoId = resolved.photoId;
    shareState.fontId = resolved.fontId;
    shareState.scrim = resolved.scrim;
    shareState.sizeId = resolved.sizeId;
    shareState.verseIndex = curVerse;
    return;
  }
  if (shareState.verseIndex !== curVerse) {
    const nextPhoto = sm.nextRotatedSharePhoto(true);
    shareState.photoId = nextPhoto.id;
    shareState.verseIndex = curVerse;
  }
}

function currentShareUrl() {
  return buildShareUrl(curDetail, shareState);
}

async function copyTextSafe(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to textarea selection copy when Clipboard API is restricted
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

async function performNativeShare(canvasEl, feedbackEl) {
  if (!curDetail) return;
  const sm = await loadShareModule();
  const shareUrl = currentShareUrl();
  const shareText = `“${curDetail.text}” — ${curDetail.ref} (KJV)`;
  const shareTitle = `${curDetail.ref} — KJV Truth`;

  if (navigator.share) {
    try {
      const { file } = await sm.canvasToPngFile(canvasEl, curDetail.ref);
      // Include shareUrl only inside text (not also as `url`) so OS share sheets never print the link twice
      const payloadWithFile = { title: shareTitle, text: `${shareText}\n${shareUrl}`, files: [file] };
      if (navigator.canShare && navigator.canShare(payloadWithFile)) {
        await navigator.share(payloadWithFile);
        logCurrentVerseShare('native-image');
        if (feedbackEl) feedbackEl.textContent = 'Shared verse image & link.';
        return;
      }
      await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
      logCurrentVerseShare('native-link');
      if (feedbackEl) feedbackEl.textContent = 'Shared verse link.';
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  try {
    await copyTextSafe(`${shareText}\n${shareUrl}`);
    logCurrentVerseShare('copy-share');
    if (feedbackEl) feedbackEl.textContent = 'Copied verse & image link to clipboard (use Download PNG to save image).';
    $('statusMain').textContent = `Copied share link for ${curDetail.ref}`;
  } catch {
    if (feedbackEl) feedbackEl.textContent = 'Use Copy Link or Download PNG below to share.';
  }
}

async function refreshShareVersePreview() {
  if (!curDetail) return;
  const sm = await loadShareModule();
  const seq = ++shareRenderSeq;
  const photo = sm.getSharePhotoById(shareState.photoId) || sm.SHARE_PHOTOS[0];
  const idx = sm.getSharePhotoIndex(photo.id) + 1;
  if ($('shareVerseTitle')) $('shareVerseTitle').textContent = `Share Verse — ${curDetail.ref}`;
  if ($('shareVerseQuoteText')) $('shareVerseQuoteText').textContent = `“${curDetail.text}”`;
  if ($('shareVerseRefText')) $('shareVerseRefText').textContent = `${curDetail.ref} (King James Version)`;
  if ($('shareVersePhotoLabel')) $('shareVersePhotoLabel').textContent = `${photo.label} (${idx} / ${sm.SHARE_PHOTOS.length})`;
  if ($('edtShareVerseUrl')) $('edtShareVerseUrl').value = currentShareUrl();

  await sm.renderVerseImageToCanvas($('shareVerseCanvas'), {
    ref: curDetail.ref,
    text: curDetail.text,
    photoId: shareState.photoId,
    fontId: shareState.fontId,
    sizeId: shareState.sizeId,
    scrim: shareState.scrim,
    fontScale: shareState.fontScale
  });
  if (seq !== shareRenderSeq) return;
}

async function openShareVerseModal(overrideOpts = null) {
  await ensureCurrentVerseSynced();
  if (!curDetail) return;
  const sm = await loadShareModule();
  ensureShareStateForVerse(sm, overrideOpts);
  if ($('shareVerseFeedback')) $('shareVerseFeedback').textContent = '';
  showModal('shareVerseModal');
  await refreshShareVersePreview();
}

function initVerseImageModalControls(sm) {
  const thumbGrid = $('shareThumbGrid');
  if (thumbGrid && thumbGrid.childElementCount === 0) {
    thumbGrid.innerHTML = sm.SHARE_PHOTOS.map((p, i) => `
      <button class="share-thumb" data-shphoto="${escapeHtml(p.id)}" type="button" title="${escapeHtml(p.label)} (${i + 1}/12)">
        <img src="${escapeHtml(p.file)}" alt="${escapeHtml(p.label)}" loading="lazy">
        <span class="share-thumb-lbl">${escapeHtml(p.label)}</span>
      </button>`).join('');
    thumbGrid.querySelectorAll('.share-thumb').forEach(btn => {
      btn.addEventListener('click', () => {
        shareState.photoId = btn.dataset.shphoto;
        syncVerseImageControls();
        refreshVerseImagePreview();
      });
    });
  }

  const fontSel = $('selShareFont');
  if (fontSel && fontSel.childElementCount === 0) {
    fontSel.innerHTML = sm.SHARE_FONTS.map(f =>
      `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`
    ).join('');
  }
}

function syncVerseImageControls() {
  $('shareThumbGrid')?.querySelectorAll('.share-thumb').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shphoto === shareState.photoId);
  });
  if ($('selShareFont')) $('selShareFont').value = shareState.fontId;
  $('shareSizeBtns')?.querySelectorAll('[data-shsize]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shsize === shareState.sizeId);
  });
  $('shareScrimBtns')?.querySelectorAll('[data-shscrim]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.shscrim === shareState.scrim);
  });
  if ($('rngShareScale')) $('rngShareScale').value = String(shareState.fontScale);
  if ($('lblShareScale')) $('lblShareScale').textContent = `${shareState.fontScale}%`;
}

async function refreshVerseImagePreview() {
  if (!curDetail) return;
  const sm = await loadShareModule();
  const seq = ++shareRenderSeq;
  const photo = sm.getSharePhotoById(shareState.photoId) || sm.SHARE_PHOTOS[0];
  const idx = sm.getSharePhotoIndex(photo.id) + 1;
  if ($('verseImageTitle')) $('verseImageTitle').textContent = `Create & Share Verse Image — ${curDetail.ref}`;
  if ($('verseImagePhotoLabel')) $('verseImagePhotoLabel').textContent = `${photo.label} (${idx} / ${sm.SHARE_PHOTOS.length})`;
  if ($('edtVerseImageUrl')) $('edtVerseImageUrl').value = currentShareUrl();

  await sm.renderVerseImageToCanvas($('verseImageCanvas'), {
    ref: curDetail.ref,
    text: curDetail.text,
    photoId: shareState.photoId,
    fontId: shareState.fontId,
    sizeId: shareState.sizeId,
    scrim: shareState.scrim,
    fontScale: shareState.fontScale
  });
  if (seq !== shareRenderSeq) return;
}

async function openVerseImageModal(overrideOpts = null) {
  await ensureCurrentVerseSynced();
  if (!curDetail) return;
  const sm = await loadShareModule();
  ensureShareStateForVerse(sm, overrideOpts);
  initVerseImageModalControls(sm);
  syncVerseImageControls();
  if ($('verseImageFeedback')) $('verseImageFeedback').textContent = '';
  showModal('verseImageModal');
  await refreshVerseImagePreview();
}

function renderReader() {
  if (!curDetail) return;
  closeVerseShareDrawer(true);
  const ch = curDetail.chapter;
  const totalChaps = bibleMeta ? bibleMeta.chapters.length : 1189;
  const ci = ch.chapterIndex;
  $('readerHeader').textContent = `${ch.ref} \u25BE  |  ${ch.verses.length} verses, ${fmtNum(ch.tokenCount)} words`;
  if ($('btnPrevChapTop')) $('btnPrevChapTop').disabled = ci <= 0;
  if ($('btnNextChapTop')) $('btnNextChapTop').disabled = ci >= totalChaps - 1;

  const body = $('readerBody');
  const versesHtml = ch.verses.map(v => {
    const vhl = getVerseHighlight(syncStore, `${ch.ref}:${v.num}`);
    return `
    <div class="reader-verse${v.index === curVerse ? ' active' : ''}" data-v="${v.index}"${vhl ? ` data-vhl="${vhl}"` : ''}>
      <span class="vnum">${v.num}</span>${hlReader.highlightText(v.text)}
    </div>`;
  }).join('');

  const prevName = ci > 0 ? chapterDisplayName(ci - 1) : '';
  const nextName = ci < totalChaps - 1 ? chapterDisplayName(ci + 1) : '';
  const footerHtml = (prevName || nextName) ? `
    <nav class="chapter-footer-nav" aria-label="Chapter navigation">
      ${prevName ? `<button class="chap-nav-btn chap-nav-prev" id="btnPrevChapBot" type="button">&#9664; ${escapeHtml(prevName)}</button>` : '<span></span>'}
      ${nextName ? `<button class="chap-nav-btn chap-nav-next" id="btnNextChapBot" type="button">Next chapter: ${escapeHtml(nextName)} &#9654;</button>` : ''}
    </nav>` : '';

  body.innerHTML = versesHtml + footerHtml;
  body.querySelectorAll('.reader-verse').forEach(el => {
    const idx = Number(el.dataset.v);
    attachVerseLongPress(el, idx);
    el.addEventListener('click', () => {
      if (longPressSuppressClick) {
        longPressSuppressClick = false;
        return;
      }
      // Don't pop the share bar if the user just dragged to select text on desktop
      if (window.getSelection && window.getSelection().toString().trim()) return;
      if (idx === curVerse && verseDrawerEl && verseDrawerOpenVerse === idx) {
        closeVerseShareDrawer(false);
        return;
      }
      openVerseShareDrawerForVerse(idx, { preserveAnchor: true });
    });
  });
  $('btnPrevChapBot')?.addEventListener('click', actions.prevChapter);
  $('btnNextChapBot')?.addEventListener('click', actions.nextChapter);
  const activeEl = body.querySelector('.reader-verse.active');
  if (activeEl) {
    readerScrollFollowMuteUntil = Date.now() + 350;
    activeEl.scrollIntoView({ block: 'center' });
  }
}

// Mobile-only: travel the default .active verse highlight down/up as the active verse scrolls out of view
function handleMobileReaderScrollFollow() {
  if (!isMobileView() || document.body.dataset.pivot !== 'read') return;
  if (!curDetail || !curDetail.chapter) return;
  if (Date.now() < readerScrollFollowMuteUntil) return;
  if (verseDrawerScrollRaf) return;
  if (verseDrawerEl && verseDrawerPinned) return;

  const body = $('readerBody');
  if (!body) return;
  const activeEl = body.querySelector('.reader-verse.active');
  if (!activeEl) return;

  const vis = getReaderVisibleBounds(body);
  const ar = activeEl.getBoundingClientRect();
  // Keep current selection untouched while it is still visible in the viewport
  if (ar.bottom > vis.top + 8 && ar.top < vis.bottom - 8) return;

  const verseEls = body.querySelectorAll('.reader-verse');
  let targetEl = null;
  if (ar.bottom <= vis.top + 8) {
    // Active verse scrolled off the top -> move selection to the first verse now entering/visible at top
    for (let i = 0; i < verseEls.length; i++) {
      const r = verseEls[i].getBoundingClientRect();
      if (r.bottom > vis.top + 12) {
        targetEl = verseEls[i];
        break;
      }
    }
  } else if (ar.top >= vis.bottom - 8) {
    // Active verse scrolled off the bottom -> move selection to the last verse still visible at bottom
    for (let i = verseEls.length - 1; i >= 0; i--) {
      const r = verseEls[i].getBoundingClientRect();
      if (r.top < vis.bottom - 12) {
        targetEl = verseEls[i];
        break;
      }
    }
  }

  if (!targetEl || targetEl === activeEl) return;
  const nextIdx = Number(targetEl.dataset.v);
  if (!Number.isInteger(nextIdx) || nextIdx < 0) return;

  activeEl.classList.remove('active');
  targetEl.classList.add('active');
  curVerse = nextIdx;
  selectSeq++; // cancel any older in-flight selectVerse RPC so header/ref never flickers back

  // Immediately sync lightweight header reference & Save star without opening the share bar
  const ch = curDetail.chapter;
  const vObj = ch.verses.find(v => v.index === nextIdx);
  if (vObj) {
    const nextRef = `${ch.ref}:${vObj.num}`;
    if ($('metroVerseRef')) $('metroVerseRef').textContent = nextRef;
    if ($('statusVerse')) $('statusVerse').textContent = nextRef;
    const btnSave = $('btnSaveVerse');
    if (btnSave) {
      const saved = isVerseSaved(nextRef);
      btnSave.textContent = saved ? '★ Saved' : '☆ Save';
      btnSave.classList.toggle('saved', saved);
    }
  }

  // Once scrolling settles, refresh Compare/Words/Numbers/Hash silently without moving scroll or rebuilding reader DOM
  clearPendingScrollSync();
  readerScrollSyncTimer = setTimeout(() => {
    readerScrollSyncTimer = null;
    if (isMobileView() && curVerse === nextIdx && (!curDetail || curDetail.verseIndex !== nextIdx)) {
      selectVerse(nextIdx, false, { keepReaderDom: true });
    }
  }, 300);
}

// ---- Result Tabs ----
function setResultTab(tabName, save = true) {
  settings.activeResultTab = tabName;
  if (save) saveSettings(settings);
  $('resultTabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  renderResultTab();
}

function renderResultTab() {
  const host = $('resultContent');
  const tab = settings.activeResultTab || 'similar';
  if (!curDetail) { host.innerHTML = ''; return; }

  if (tab === 'similar') {
    const items = curDetail.similar || [];
    if (items.length === 0) {
      host.innerHTML = '<div class="empty-msg">No similar verses found with the current Compare options.</div>';
      return;
    }
    host.innerHTML = items.map(s => `
      <div class="res-item" data-v="${s.verse}">
        <div class="res-head">${escapeHtml(s.ref)} &nbsp;|&nbsp; ${s.score.toFixed(1)}% similar &nbsp;|&nbsp; ${s.sharedCount} shared words</div>
        <div class="res-text">${hlCompare.highlightText(s.text)}</div>
        <div class="res-info">shared: ${escapeHtml(s.sharedWords)}</div>
      </div>`).join('');
  } else if (tab === 'phrases') {
    const items = curDetail.phrases || [];
    if (items.length === 0) {
      host.innerHTML = '<div class="empty-msg">No shared phrases found with the current Compare options.</div>';
      return;
    }
    host.innerHTML = items.map(p => `
      <div class="res-item" data-v="${p.verse}">
        <div class="res-head">${escapeHtml(p.ref)} &nbsp;|&nbsp; ${p.wordCount} words in a row (${p.contentWords} significant)</div>
        <div class="res-text">${hlCompare.highlightText(p.text)}</div>
        <div class="res-info">shared phrase: "${escapeHtml(p.phrase)}"</div>
      </div>`).join('');
  } else if (tab === 'xrefs') {
    const items = curDetail.xrefs || [];
    if (items.length === 0) {
      host.innerHTML = '<div class="empty-msg">No cross references found for this verse with the current options.</div>';
      return;
    }
    host.innerHTML = items.map(x => `
      <div class="res-item" data-v="${x.verse}">
        <div class="res-head">${escapeHtml(x.rangeRef)} &nbsp;|&nbsp; ${escapeHtml(x.direction)} &nbsp;|&nbsp; ${x.testament} &nbsp;|&nbsp; ${x.votes} votes</div>
        <div class="res-text">${hlCompare.highlightText(x.text)}</div>
      </div>`).join('');
  } else if (tab === 'search') {
    if (!activeSearch) {
      host.innerHTML = '<div class="empty-msg">Type a word or phrase in the Search box above.</div>';
      return;
    }
    if (activeSearch.message) {
      host.innerHTML = `<div class="empty-msg">${escapeHtml(activeSearch.message)}</div>`;
      return;
    }
    const items = activeSearch.displayVerses || [];
    if (items.length === 0) {
      host.innerHTML = '<div class="empty-msg">No verses matched.</div>';
      return;
    }
    let html = items.map(v => `
      <div class="res-item" data-v="${v.verse}">
        <div class="res-head">${escapeHtml(v.ref)} &nbsp;|&nbsp; ${v.occ} ${v.occ === 1 ? 'hit' : 'hits'}</div>
        <div class="res-text">${hlSearch.highlightText(v.text)}</div>
      </div>`).join('');
    if (items.length < activeSearch.matchCount) {
      html += `<div class="empty-msg">... ${fmtNum(activeSearch.matchCount - items.length)} more matching verses not listed (limit ${fmtNum(settings.maxDisplay)} in Tools &gt; Settings). Counts below include every verse.</div>`;
    }
    host.innerHTML = html;
  }

  host.querySelectorAll('.res-item').forEach(el => {
    el.addEventListener('dblclick', () => selectVerse(Number(el.dataset.v), true));
    el.addEventListener('click', async () => {
      if (isMobileView()) {
        await selectVerse(Number(el.dataset.v), true);
        setMetroPivot('read');
      }
    });
  });
}

// ---- Search ----
async function runSearch() {
  const q = $('edtSearch').value.trim();
  settings.lastQuery = $('edtSearch').value;
  saveSettings(settings);

  if (!q) {
    activeSearch = null;
    firstMatchVerse = -1;
    hlReader.setSearch([], true, false);
    hlSearch.setSearch([], true, false);
    $('lblSearchInfo').textContent = '';
    $('cntSearch').textContent = '0';
    $('statusSearch').textContent = '';
    updateTreeNodeIcons();
    renderReader();
    renderResultTab();
    if (curVerse >= 0) await selectVerse(curVerse, false);
    return;
  }

  const res = await callWorker('search', {
    query: q,
    verseIndex: curVerse,
    options: {
      mode: settings.mode,
      scope: settings.scope,
      scopeBook: curDetail ? curDetail.book : 0,
      scopeChapterIndex: curDetail ? curDetail.chapterIndex : 0,
      includeStopWords: settings.includeStopWords,
      caseSensitive: settings.caseSensitive,
      wholeWords: settings.wholeWords,
      includePossessives: settings.includePossessives,
      includeSupplied: settings.includeSupplied,
      maxDisplay: settings.maxDisplay
    }
  });

  activeSearch = res.search;
  firstMatchVerse = activeSearch.firstMatchVerse ?? -1;

  if (activeSearch.message) {
    $('lblSearchInfo').textContent = activeSearch.message;
    $('cntSearch').textContent = '0';
    $('statusSearch').textContent = '';
    hlReader.setSearch([], true, false);
    hlSearch.setSearch([], true, false);
  } else {
    const modeLabel = activeSearch.isReferenceSearch
      ? `Reference: ${activeSearch.refLabel || q}`
      : { all: 'All words', any: 'Any word', phrase: 'Exact phrase' }[settings.mode];
    const scopeLabel = { bible: 'Whole Bible', ot: 'Old Testament', nt: 'New Testament', book: 'Current book', chapter: 'Current chapter' }[settings.scope];
    $('lblSearchInfo').textContent = activeSearch.isReferenceSearch
      ? `${fmtNum(activeSearch.matchCount)} verse${activeSearch.matchCount === 1 ? '' : 's'} | ${modeLabel} | ${scopeLabel}`
      : `${fmtNum(activeSearch.matchCount)} verses, ${fmtNum(activeSearch.totalOccurrences)} hits | ${modeLabel} | ${scopeLabel}${activeSearch.ignoredStopWords ? ' | ignored: ' + activeSearch.ignoredStopWords : ''}`;
    $('cntSearch').textContent = fmtNum(activeSearch.matchCount);
    $('statusSearch').textContent = `${fmtNum(activeSearch.matchCount)} verses / ${fmtNum(activeSearch.totalOccurrences)} hits (${activeSearch.elapsedMs} ms)`;
    hlReader.setSearch(activeSearch.highlightWords, settings.wholeWords, settings.caseSensitive);
    hlSearch.setSearch(activeSearch.highlightWords, settings.wholeWords, settings.caseSensitive);
    renderStats(activeSearch);
    if (res.numberRows) {
      if (curDetail) curDetail.numberRows = res.numberRows;
      renderNumbersTable(res.numberRows);
    }
  }

  renderReader();
  setResultTab('search');

  if (firstMatchVerse >= 0 && settings.highlightFirstInTree && settings.autoExpandTree) {
    await revealVerseInTree(firstMatchVerse, true);
  }
  updateTreeNodeIcons();
}

// ---- Tables & Bottom Stats ----
function setStatsTab(tabName, save = true) {
  settings.activeStatsTab = tabName;
  if (save) saveSettings(settings);
  $('statsTabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  $('viewSummary').classList.toggle('hidden', tabName !== 'summary');
  $('viewBooks').classList.toggle('hidden', tabName !== 'books');
  $('viewChapters').classList.toggle('hidden', tabName !== 'chapters');
  $('viewNumbers').classList.toggle('hidden', tabName !== 'numbers');
}

function sortRows(rows, st, keepTotalLast = false) {
  if (!st.col) return rows;
  const copy = [...rows];
  copy.sort((a, b) => {
    if (keepTotalLast && a.isTotal) return 1;
    if (keepTotalLast && b.isTotal) return -1;
    let va = a[st.col], vb = b[st.col];
    if (typeof va === 'string' && va.endsWith('%')) { va = parseFloat(va); vb = parseFloat(vb); }
    const cmp = (typeof va === 'number' && typeof vb === 'number')
      ? va - vb
      : String(va).localeCompare(String(vb));
    return st.desc ? -cmp : cmp;
  });
  return copy;
}

function renderVerseWords() {
  if (!curDetail) return;
  const rows = sortRows(curDetail.verseWords || [], sortState.verseWords);
  const tbody = $('tblVerseWords').querySelector('tbody');
  tbody.innerHTML = rows.map(w => `
    <tr data-word="${escapeHtml(w.word)}">
      <td>${escapeHtml(w.word)}</td>
      <td class="num">${w.inVerse}</td>
      <td class="num">${fmtNum(w.inBible)}</td>
      <td class="num">${fmtNum(w.verses)}</td>
      <td>${w.isStop ? 'stop word' : ''}</td>
    </tr>`).join('');
  tbody.querySelectorAll('tr').forEach(tr => {
    const goSearch = () => {
      $('edtSearch').value = tr.dataset.word;
      runSearch();
      if (isMobileView()) setMetroPivot('search');
    };
    tr.addEventListener('dblclick', goSearch);
    tr.addEventListener('click', () => { if (isMobileView()) goSearch(); });
  });
}

let currentStatsData = null;

function renderStats(stats) {
  currentStatsData = stats;
  $('viewSummary').textContent = stats.summaryText || '';

  const bRows = sortRows(stats.bookRows || [], sortState.books, true);
  $('tblBooks').querySelector('tbody').innerHTML = bRows.map(b => `
    <tr class="${b.isTotal ? 'total-row' : ''}">
      <td>${escapeHtml(b.isTotal ? b.name : bookDisplayName(b.name))}</td>
      <td class="num">${fmtNum(b.verses)}</td>
      <td class="num">${fmtNum(b.occ)}</td>
      <td class="num">${escapeHtml(b.pct)}</td>
      <td class="num">${escapeHtml(b.per1000)}</td>
    </tr>`).join('');

  const cRows = sortRows(stats.chapterRows || [], sortState.chapters);
  const cBody = $('tblChapters').querySelector('tbody');
  cBody.innerHTML = cRows.map(c => `
    <tr data-first="${c.firstVerse}">
      <td>${escapeHtml(c.name)}</td>
      <td class="num">${fmtNum(c.verses)}</td>
      <td class="num">${fmtNum(c.occ)}</td>
      <td class="num">${escapeHtml(c.pct)}</td>
      <td class="num">${escapeHtml(c.per1000)}</td>
    </tr>`).join('');
  cBody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('dblclick', () => selectVerse(Number(tr.dataset.first), true));
  });
}

let currentNumberRows = [];

function renderNumbersTable(rows) {
  currentNumberRows = rows || [];
  const sorted = sortRows(currentNumberRows, sortState.numbers);
  $('tblNumbers').querySelector('tbody').innerHTML = sorted.map(r => `
    <tr class="${r.exact21 ? 'exact21' : ''}">
      <td>${escapeHtml(r.label)}</td>
      <td>${escapeHtml(r.category)}</td>
      <td class="num">${r.inVerse > 0 ? r.inVerse : '-'}</td>
      <td class="num">${fmtNum(r.total)}</td>
      <td class="num">${fmtNum(r.times3)}</td>
      <td class="num">${escapeHtml(r.div3Text)}</td>
      <td class="num">${fmtNum(r.times7)}</td>
      <td class="num">${escapeHtml(r.div7Text)}</td>
      <td>${escapeHtml(r.note)}</td>
    </tr>`).join('');
}

function wireTableSorting(tableId, stateKey, rerender) {
  $(tableId).querySelectorAll('th[data-col]').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      const st = sortState[stateKey];
      if (st.col === col) st.desc = !st.desc;
      else { st.col = col; st.desc = th.classList.contains('num'); }
      rerender();
    });
  });
}

// ---- Settings Dialog ----
let draftRules = [];
let draftRuleIdx = 0;

function openSettings() {
  draftRules = cloneRules(settings.highlightRules);
  draftRuleIdx = 0;
  renderRuleList();
  $('memStops').value = settings.stopWords.join('\n');
  updateStopCount();
  $('numMinChars').value = settings.minSearchChars;
  $('numDebounce').value = settings.debounceMs;
  $('numMaxDisplay').value = settings.maxDisplay;
  $('numFontSize').value = settings.fontSize;
  $('numMinShared').value = settings.cmpMinShared;
  $('numMinPhrase').value = settings.cmpMinPhrase;
  $('numMaxResults').value = settings.cmpMaxResults;
  $('numMinVotes').value = settings.cmpMinVotes;
  showModal('settingsModal');
}

function closeSettings() {
  $('settingsModal').classList.add('hidden');
}

function renderRuleList() {
  const host = $('ruleList');
  host.innerHTML = draftRules.map((r, i) => `
    <div class="rule-item${i === draftRuleIdx ? ' active' : ''}" data-i="${i}">
      <input type="checkbox" ${r.enabled ? 'checked' : ''} data-chk="${i}">
      <span class="rule-swatch" style="background:${sanitizeHexColor(r.color)}"></span>
      <span>${escapeHtml(r.name)}</span>
    </div>`).join('');
  host.querySelectorAll('.rule-item').forEach(el => {
    el.addEventListener('click', e => {
      if (e.target.tagName === 'INPUT') return;
      draftRuleIdx = Number(el.dataset.i);
      renderRuleList();
    });
  });
  host.querySelectorAll('input[data-chk]').forEach(cb => {
    cb.addEventListener('change', () => {
      draftRules[Number(cb.dataset.chk)].enabled = cb.checked;
      updateHlPreview();
    });
  });
  const cur = draftRules[draftRuleIdx];
  $('edtRuleName').value = cur ? cur.name : '';
  $('edtRuleColor').value = cur ? sanitizeHexColor(cur.color) : '#B00020';
  $('memRuleWords').value = cur ? formatWordsText(cur.words) : '';
  $('chkRuleBold').checked = cur ? !!cur.bold : false;
  $('chkRuleItalic').checked = cur ? !!cur.italic : false;
  $('chkRuleCase').checked = cur ? !!cur.caseSensitive : false;
  updateHlPreview();
}

function updateHlPreview() {
  hlPreview.darkMode = !!settings.darkMode;
  hlPreview.enabled = true;
  hlPreview.setRules(draftRules);
  $('hlPreview').innerHTML = hlPreview.highlightText(SAMPLE_PREVIEW);
}

function updateStopCount() {
  const n = $('memStops').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).length;
  $('lblStopCount').textContent = `${n} stop words`;
}

// ---- Actions ----
const actions = {
  focusSearch: () => { $('edtSearch').focus(); $('edtSearch').select(); },
  searchNow: () => { clearTimeout(searchTimer); runSearch(); },
  clearSearch: () => { clearTimeout(searchTimer); $('edtSearch').value = ''; runSearch(); $('edtSearch').focus(); },
  prevVerse: () => { if (curVerse > 0) selectVerse(curVerse - 1, true); },
  nextVerse: () => { if (bibleMeta && curVerse < bibleMeta.verseCount - 1) selectVerse(curVerse + 1, true); },
  prevChapter: () => {
    if (!curDetail || curDetail.chapterIndex <= 0) return;
    selectVerse(bibleMeta.chapters[curDetail.chapterIndex - 1].firstVerse, true);
  },
  nextChapter: () => {
    if (!curDetail || curDetail.chapterIndex >= bibleMeta.chapters.length - 1) return;
    selectVerse(bibleMeta.chapters[curDetail.chapterIndex + 1].firstVerse, true);
  },
  copyVerse: async () => {
    await ensureCurrentVerseSynced();
    if (!curDetail) return;
    navigator.clipboard?.writeText(`${curDetail.ref} ${curDetail.text}`);
    $('statusMain').textContent = `Copied ${curDetail.ref} to clipboard`;
  },
  shareVerse: () => openShareVerseModal(),
  createVerseImage: () => openVerseImageModal(),
  toggleSaveVerse: async () => {
    await ensureCurrentVerseSynced();
    if (!curDetail) return;
    const ref = curDetail.ref;
    const nextSaved = !isBookmarked(syncStore, ref);
    setBookmark(syncStore, ref, nextSaved);
    ensureUserCollections();
    $('statusMain').textContent = nextSaved
      ? `Saved ${ref} to Saved Verses`
      : `Removed ${ref} from Saved Verses`;
    saveSettings(settings);
    updateSaveVerseButton();
    updateStartScreenTiles();
  },
  openSavedVerses: () => openSavedVersesModal(),
  openStartScreen: () => openStartScreen(),
  openThemeModal: () => openThemeModal(),
  openBookPicker: () => openBookPicker(),
  openResStrongs: () => openDesktopResourcesModal('strongs', { filter: 'verse', query: '' }),
  openResWebster: () => openDesktopResourcesModal('webster'),
  openResFirstMentions: () => openDesktopResourcesModal('firstMentions'),
  openResPrayers: () => openDesktopResourcesModal('prayers'),
  openResCarols: () => openDesktopResourcesModal('carols'),
  openResShared: () => openDesktopResourcesModal('shared'),
  goTo: () => {
    $('edtGoto').value = curDetail ? curDetail.ref : 'Genesis 1:1';
    $('gotoError').textContent = '';
    showModal('gotoModal');
    $('edtGoto').focus();
    $('edtGoto').select();
  },
  refreshCompare: () => selectVerse(curVerse, false),
  openSettings,
  openAbout: () => openAboutView('overview'),
  resetLayout: () => {
    const def = defaultSettings();
    settings.treeWidth = def.treeWidth;
    settings.wordsPanelWidth = def.wordsPanelWidth;
    settings.bottomHeight = def.bottomHeight;
    settings.readerHeight = def.readerHeight;
    saveSettings(settings);
    applyLayout();
  },
  exportTxt: async () => {
    if (!currentStatsData) return;
    let out = currentStatsData.summaryText + '\n';
    if (activeSearch && activeSearch.displayVerses?.length) {
      out += '\nMATCHING VERSES\n===============\n';
      for (const v of activeSearch.displayVerses) out += `${v.ref} (${v.occ})\t${v.text}\n`;
    }
    const safe = (activeSearch?.query || curDetail?.ref || 'report').replace(/[^A-Za-z0-9_-]+/g, '_');
    const { exportTextFile } = await loadPdfModule();
    exportTextFile(`KJVTruth-${safe}.txt`, out);
  },
  exportPdf: async () => {
    if (!curDetail) return;
    // Open popup synchronously inside the user gesture before awaiting dynamic import
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) {
      showInfoModal('Pop-up Blocked', 'Your browser blocked the Research Report window. Please allow pop-ups for kjvtruth.org to open and print the PDF report.');
      return;
    }
    await ensureCurrentVerseSynced();
    const isSearch = Boolean(activeSearch && !activeSearch.message && $('edtSearch').value.trim());
    const { exportResearchPdf } = await loadPdfModule();
    exportResearchPdf({
      ref: curDetail.ref,
      verseText: curDetail.text,
      numberRows: currentNumberRows,
      similar: curDetail.similar,
      phrases: curDetail.phrases,
      xrefs: curDetail.xrefs,
      stats: isSearch ? activeSearch : currentStatsData,
      isUserSearch: isSearch,
      searchVerses: isSearch ? activeSearch.displayVerses : [],
      maxSearchVerses: settings.maxDisplay,
      onBlocked: (title, msg) => showInfoModal(title, msg),
      targetWindow: win
    });
  },
  exportSettings: async () => {
    const { exportTextFile } = await loadPdfModule();
    const bundle = { ...settings, syncSnapshot: exportSyncSnapshot(syncStore) };
    exportTextFile('kjvtruth-settings.json', JSON.stringify(bundle, null, 2));
  },
  importSettings: () => $('fileImportSettings').click(),
  prayerPrev: () => stepActivePrayer(-1),
  prayerNext: () => stepActivePrayer(1),
  prayerSave: () => toggleSaveActivePrayer(),
  prayerShare: () => shareActivePrayer(),
  prayerBible: () => openActivePrayerInBible(),
  prayerStrongs: () => openActivePrayerInStrongs()
};

// ---- Menus & Event Wiring ----
function initMenus() {
  const groups = document.querySelectorAll('.menu-group');
  const closeAll = () => groups.forEach(g => g.classList.remove('open'));

  groups.forEach(g => {
    const trig = g.querySelector('.menu-trigger');
    trig.addEventListener('click', e => {
      e.stopPropagation();
      const wasOpen = g.classList.contains('open');
      closeAll();
      if (!wasOpen) g.classList.add('open');
    });
    trig.addEventListener('mouseenter', () => {
      if (document.querySelector('.menu-group.open')) {
        closeAll();
        g.classList.add('open');
      }
    });
  });
  document.addEventListener('click', closeAll);

  document.querySelectorAll('[data-action]').forEach(btn => {
    btn.addEventListener('click', () => { closeAll(); actions[btn.dataset.action]?.(); });
  });
  document.querySelectorAll('[data-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAll();
      const key = btn.dataset.toggle;
      settings[key] = !settings[key];
      saveSettings(settings);
      onOptionChanged(key);
    });
  });
  document.querySelectorAll('[data-radio]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAll();
      const [key, val] = btn.dataset.radio.split(':');
      settings[key] = val;
      saveSettings(settings);
      onOptionChanged(key);
    });
  });
}

function onOptionChanged(key) {
  syncMenusAndChecks();
  if (key === 'darkMode' || key === 'highlightNames') {
    applyTheme();
  } else if (key === 'showVerseOfDay') {
    updateVerseOfDay();
  } else if (key === 'highlightFirstInTree' || key === 'autoExpandTree') {
    if (firstMatchVerse >= 0 && settings.highlightFirstInTree && settings.autoExpandTree) {
      revealVerseInTree(firstMatchVerse, true).then(updateTreeNodeIcons);
    } else {
      updateTreeNodeIcons();
    }
  } else if (key.startsWith('cmp')) {
    selectVerse(curVerse, false);
  } else if ($('edtSearch').value.trim()) {
    runSearch();
  }
}

function wireUI() {
  initMenus();
  initSplitters();

  $('btnSearch').addEventListener('click', actions.searchNow);
  $('btnClear').addEventListener('click', actions.clearSearch);
  $('btnPrev').addEventListener('click', actions.prevVerse);
  $('btnNext').addEventListener('click', actions.nextVerse);
  $('btnGoTo').addEventListener('click', actions.goTo);
  $('btnExportPdf').addEventListener('click', actions.exportPdf);
  const openVotd = async () => {
    if (votdVerse < 0) return;
    await selectVerse(votdVerse, true);
    if (isMobileView()) setMetroPivot('read');
  };
  $('btnVotdRead').addEventListener('click', openVotd);
  $('votdText').addEventListener('click', openVotd);
  $('btnVotdDismiss').addEventListener('click', () => {
    settings.showVerseOfDay = false;
    saveSettings(settings);
    syncMenusAndChecks();
    updateVerseOfDay();
  });

  // Windows Phone Metro mobile pivot & bottom app bar
  document.body.dataset.pivot = isMobileView() ? 'start' : 'read';
  $('metroPivots')?.querySelectorAll('.metro-pivot').forEach(btn => {
    btn.addEventListener('click', () => setMetroPivot(btn.dataset.pivot));
  });
  $('metroAppBar')?.querySelectorAll('[data-maction]').forEach(btn => {
    const act = btn.dataset.maction;
    let holdTimer = null;
    let didHold = false;
    if (act === 'prevVerse' || act === 'nextVerse') {
      const startHold = () => {
        didHold = false;
        holdTimer = setTimeout(() => {
          didHold = true;
          if (act === 'prevVerse') actions.prevChapter();
          else actions.nextChapter();
        }, 450);
      };
      const cancelHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
      btn.addEventListener('touchstart', startHold, { passive: true });
      btn.addEventListener('touchend', cancelHold, { passive: true });
      btn.addEventListener('touchcancel', cancelHold, { passive: true });
    }
    btn.addEventListener('click', () => {
      if (didHold) { didHold = false; return; }
      if (act === 'openTheme' || act === 'toggleTheme') {
        openThemeModal();
      } else {
        actions[act]?.();
      }
    });
  });
  $('btnQuickTheme').addEventListener('click', () => {
    settings.darkMode = !settings.darkMode;
    saveSettings(settings);
    applyTheme();
  });
  // Strictly keep desktop (> 900px) on the classic Windows/Lazarus shell even after resizing
  window.matchMedia('(max-width: 900px)').addEventListener('change', e => {
    syncMetroAppBarMode();
    if (!e.matches) {
      closeStartScreen();
      applyLayout();
    } else {
      closeDesktopResourcesModal();
      mountResourcesSubpages(false);
      renderEcosystemTiles();
      updateStartScreenTiles();
      syncMetroAppBarMode();
    }
  });
  window.addEventListener('resize', syncMetroHeaderHeight);

  // Shared Mobile Metro Header text links ("theme" and "dark")
  $('btnMetroTheme')?.addEventListener('click', openThemeModal);
  $('btnMetroDark')?.addEventListener('click', () => {
    settings.darkMode = !settings.darkMode;
    saveSettings(settings);
    applyTheme();
  });

  $('btnSaveVerse')?.addEventListener('click', actions.toggleSaveVerse);
  $('readerBody')?.addEventListener('scroll', () => {
    if (readerScrollFollowRaf) return;
    readerScrollFollowRaf = requestAnimationFrame(() => {
      readerScrollFollowRaf = 0;
      handleMobileReaderScrollFollow();
    });
  }, { passive: true });
  $('readerHeader')?.addEventListener('click', openBookPicker);
  $('btnPrevChapTop')?.addEventListener('click', actions.prevChapter);
  $('btnNextChapTop')?.addEventListener('click', actions.nextChapter);
  $('btnClosePicker')?.addEventListener('click', () => $('pickerModal').classList.add('hidden'));
  $('btnPickerCancel')?.addEventListener('click', () => $('pickerModal').classList.add('hidden'));
  $('btnPickerBack')?.addEventListener('click', () => {
    $('pickerChapsView').classList.add('hidden');
    $('pickerBooksView').classList.remove('hidden');
  });

  const wireTile = (id, fn) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('click', fn);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
    });
  };
  wireTile('tileVotd', async () => {
    if (votdVerse >= 0) await selectVerse(votdVerse, true);
    if (isMobileView()) setMetroPivot('read');
  });
  wireTile('tileBible', () => {
    if (isMobileView()) setMetroPivot('read');
  });
  wireTile('tileSaved', () => openSavedVersesModal());
  wireTile('tileJourney', () => {
    if (isMobileView()) setMetroPivot('read');
  });
  wireTile('tileSearch', () => {
    if (isMobileView()) setMetroPivot('search');
    else actions.focusSearch();
  });
  wireTile('tileCompare', () => {
    if (isMobileView()) setMetroPivot('compare');
    else setResultTab(bestCompareTab(curDetail, 'xrefs'));
  });
  wireTile('tileNumbers', () => {
    if (isMobileView()) setMetroPivot('numbers');
    else setStatsTab('numbers');
  });
  wireTile('tileTheme', () => openThemeModal());
  wireTile('tileResources', () => {
    if (isMobileView()) setMetroPivot('resources');
  });
  wireTile('tileAbout', () => actions.openAbout());
  wireTile('tileResStrongs', () => setResourcesView('strongs', { filter: 'verse', query: '' }));
  wireTile('tileResWebster', () => setResourcesView('webster'));
  wireTile('tileResFirstMentions', () => setResourcesView('firstMentions'));
  wireTile('tileResPrayers', () => setResourcesView('prayers'));
  wireTile('tileResCarols', () => setResourcesView('carols'));
  wireTile('tileResShared', () => setResourcesView('shared'));
  wireTile('tileResSaved', () => openSavedVersesModal());
  $('btnWordsOpenLexicon')?.addEventListener('click', () => openVerseLexiconStudy());

  $('btnSharedBack')?.addEventListener('click', () => setResourcesView('hub'));
  $('btnClearSharedVerses')?.addEventListener('click', () => {
    clearSharedVerses(syncStore);
    renderSharedVersesView();
    updateResourcesTiles();
    updateStartScreenTiles();
  });
  $('btnCarolsBack')?.addEventListener('click', () => {
    if (activeCarolId) {
      activeCarolId = null;
      $('carolReaderPane')?.classList.add('hidden');
      $('carolsListPane')?.classList.remove('hidden');
      if ($('btnCarolsBack')) $('btnCarolsBack').innerHTML = '&larr; resources';
      if ($('carolsHeaderTitle')) $('carolsHeaderTitle').textContent = 'christmas carols';
      renderCarolsList();
      if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
      if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
    } else {
      setResourcesView('hub');
    }
  });
  $('edtCarolSearch')?.addEventListener('input', () => renderCarolsList());
  $('carolSourceFilters')?.querySelectorAll('[data-csrc]').forEach(btn => {
    btn.addEventListener('click', () => {
      carolSourceFilter = btn.dataset.csrc || 'all';
      $('carolSourceFilters').querySelectorAll('[data-csrc]').forEach(b =>
        b.classList.toggle('active', b.dataset.csrc === carolSourceFilter)
      );
      renderCarolsList();
    });
  });
  $('btnCarolPrev')?.addEventListener('click', () => {
    if (!activeCarolId || !carolFilteredList.length) return;
    const i = carolFilteredList.findIndex(c => c.id === activeCarolId);
    if (i > 0) openCarolReader(carolFilteredList[i - 1].id);
  });
  $('btnCarolNext')?.addEventListener('click', () => {
    if (!activeCarolId || !carolFilteredList.length) return;
    const i = carolFilteredList.findIndex(c => c.id === activeCarolId);
    if (i >= 0 && i < carolFilteredList.length - 1) openCarolReader(carolFilteredList[i + 1].id);
  });
  $('btnCarolCopy')?.addEventListener('click', async () => {
    if (!activeCarolId || !carolsData) return;
    const carol = (carolsData.carols || []).find(c => c.id === activeCarolId);
    if (!carol) return;
    const fullText = `${carol.title}\n\n${carol.stanzas.map(st => st.join('\n')).join('\n\n')}\n\n— Source: ${carol.sourceRef} (Public Domain via kjvtruth.org)`;
    try {
      await copyTextSafe(fullText);
      if ($('carolCopyFeedback')) $('carolCopyFeedback').textContent = 'Copied full carol text to clipboard.';
    } catch {
      if ($('carolCopyFeedback')) $('carolCopyFeedback').textContent = 'Could not access clipboard.';
    }
  });
  $('btnPrayersBack')?.addEventListener('click', () => {
    if (activePrayerId) {
      activePrayerId = null;
      $('prayerReaderPane')?.classList.add('hidden');
      $('prayersListPane')?.classList.remove('hidden');
      renderPrayersList();
      syncMetroAppBarMode();
      if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
      if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
    } else {
      setResourcesView('hub');
    }
  });
  $('btnPrayersResetFilter')?.addEventListener('click', () => {
    prayerCategoryFilter = 'all';
    if ($('edtPrayerSearch')) $('edtPrayerSearch').value = '';
    renderPrayersList();
    if ($('resourcesScreen')) $('resourcesScreen').scrollTop = 0;
    if ($('resourcesModalBody')) $('resourcesModalBody').scrollTop = 0;
  });
  $('edtPrayerSearch')?.addEventListener('input', () => renderPrayersList());
  $('prayerCategoryFilters')?.querySelectorAll('[data-pcat]').forEach(btn => {
    btn.addEventListener('click', () => {
      prayerCategoryFilter = btn.dataset.pcat || 'all';
      renderPrayersList();
    });
  });
  $('btnPrayerPrev')?.addEventListener('click', () => stepActivePrayer(-1));
  $('btnPrayerNext')?.addEventListener('click', () => stepActivePrayer(1));
  $('btnPrayerSave')?.addEventListener('click', () => toggleSaveActivePrayer());
  $('btnPrayerShare')?.addEventListener('click', () => shareActivePrayer());
  $('btnPrayerCopy')?.addEventListener('click', () => copyActivePrayer());
  $('btnPrayerOpenBible')?.addEventListener('click', () => openActivePrayerInBible());
  $('btnPrayerOpenStrongs')?.addEventListener('click', () => openActivePrayerInStrongs());
  $('btnFooterAbout')?.addEventListener('click', () => openAboutView('overview'));
  $('btnFooterIntegrity')?.addEventListener('click', () => openAboutView('integrity'));
  $('aboutModalTabs')?.querySelectorAll('.tab').forEach(b => {
    b.addEventListener('click', () => setAboutModalTab(b.dataset.amtab));
  });
  $('btnModalCopySha')?.addEventListener('click', async () => {
    const sha = $('lblModalKjvSha')?.textContent?.trim() || '';
    if (!sha) return;
    await copyTextSafe(sha);
    if ($('modalShaFeedback')) $('modalShaFeedback').textContent = 'SHA-256 checksum copied!';
  });
  renderEcosystemTiles();

  // Saved Verses, Highlights & Theme Modals
  $('savedModalTabs')?.querySelectorAll('.tab').forEach(b => {
    b.addEventListener('click', () => setSavedModalTab(b.dataset.svtab));
  });
  $('btnCloseSaved')?.addEventListener('click', () => $('savedModal').classList.add('hidden'));
  $('btnSavedOk')?.addEventListener('click', () => $('savedModal').classList.add('hidden'));
  $('btnSaveCurrentFromModal')?.addEventListener('click', () => {
    actions.toggleSaveVerse();
    openSavedVersesModal('saved');
  });

  // PWA Install App triggers (shown only when browser fires beforeinstallprompt)
  const triggerInstall = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try { await deferredInstallPrompt.userChoice; } catch {}
    deferredInstallPrompt = null;
    $('btnInstallApp')?.classList.add('hidden');
    $('btnFooterInstall')?.classList.add('hidden');
    $('sepFooterInstall')?.classList.add('hidden');
  };
  $('btnInstallApp')?.addEventListener('click', triggerInstall);
  $('btnFooterInstall')?.addEventListener('click', triggerInstall);
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    $('btnInstallApp')?.classList.remove('hidden');
    $('btnFooterInstall')?.classList.remove('hidden');
    $('sepFooterInstall')?.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    $('btnInstallApp')?.classList.add('hidden');
    $('btnFooterInstall')?.classList.add('hidden');
    $('sepFooterInstall')?.classList.add('hidden');
    $('statusMain').textContent = 'KJV Truth installed — works completely offline!';
  });
  window.addEventListener('offline', () => {
    $('statusMain').textContent = 'Offline mode — Bible text, highlights & progress saved on device';
  });
  window.addEventListener('online', () => {
    if (curDetail) $('statusMain').textContent = `Back online — ${curDetail.ref}`;
  });
  $('btnCloseTheme')?.addEventListener('click', () => $('themeModal').classList.add('hidden'));
  $('btnThemeOk')?.addEventListener('click', () => $('themeModal').classList.add('hidden'));
  $('btnBackdropPhoto')?.addEventListener('click', () => {
    settings.shellBackdrop = 'photo';
    saveSettings(settings);
    applyTheme();
  });
  $('btnBackdropSolid')?.addEventListener('click', () => {
    settings.shellBackdrop = 'solid';
    saveSettings(settings);
    applyTheme();
  });
  $('btnThemeLight')?.addEventListener('click', () => {
    settings.darkMode = false;
    saveSettings(settings);
    applyTheme();
  });
  $('btnThemeDark')?.addEventListener('click', () => {
    settings.darkMode = true;
    saveSettings(settings);
    applyTheme();
  });

  $('chkHighlightFirst').addEventListener('change', () => {
    settings.highlightFirstInTree = $('chkHighlightFirst').checked;
    saveSettings(settings);
    onOptionChanged('highlightFirstInTree');
  });
  $('chkAutoExpandTree').addEventListener('change', () => {
    settings.autoExpandTree = $('chkAutoExpandTree').checked;
    saveSettings(settings);
    onOptionChanged('autoExpandTree');
  });
  $('chkExactMatch').addEventListener('change', () => {
    settings.mode = $('chkExactMatch').checked ? 'phrase' : 'all';
    saveSettings(settings);
    onOptionChanged('mode');
  });

  $('edtSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = $('edtSearch').value.trim();
    if (!q) { runSearch(); return; }
    if (settings.searchAsYouType && q.length >= settings.minSearchChars) {
      searchTimer = setTimeout(runSearch, Math.max(50, settings.debounceMs));
    }
  });
  $('edtSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); actions.searchNow(); }
    else if (e.key === 'Escape') { e.preventDefault(); actions.clearSearch(); }
  });

  $('resultTabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setResultTab(b.dataset.tab)));
  $('statsTabs').querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setStatsTab(b.dataset.tab)));

  wireTableSorting('tblVerseWords', 'verseWords', renderVerseWords);
  wireTableSorting('tblBooks', 'books', () => currentStatsData && renderStats(currentStatsData));
  wireTableSorting('tblChapters', 'chapters', () => currentStatsData && renderStats(currentStatsData));
  wireTableSorting('tblNumbers', 'numbers', () => renderNumbersTable(currentNumberRows));

  // Settings modal tabs & controls
  $('settingsTabs').querySelectorAll('.tab').forEach(b => {
    b.addEventListener('click', () => {
      const t = b.dataset.stab;
      $('settingsTabs').querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.stab === t));
      $('stabHighlights').classList.toggle('hidden', t !== 'highlights');
      $('stabStopwords').classList.toggle('hidden', t !== 'stopwords');
      $('stabOptions').classList.toggle('hidden', t !== 'options');
    });
  });
  const syncRule = () => {
    const cur = draftRules[draftRuleIdx];
    if (!cur) return;
    cur.name = $('edtRuleName').value;
    cur.color = sanitizeHexColor($('edtRuleColor').value, cur.color || '#B00020');
    cur.words = parseWordsText($('memRuleWords').value);
    cur.bold = $('chkRuleBold').checked;
    cur.italic = $('chkRuleItalic').checked;
    cur.caseSensitive = $('chkRuleCase').checked;
    renderRuleList();
  };
  ['edtRuleName', 'edtRuleColor', 'memRuleWords', 'chkRuleBold', 'chkRuleItalic', 'chkRuleCase'].forEach(id => {
    $(id).addEventListener('input', syncRule);
    $(id).addEventListener('change', syncRule);
  });
  $('btnRuleAdd').addEventListener('click', () => {
    draftRules.push({ name: `New group ${draftRules.length + 1}`, enabled: true, color: '#0B5DAA', bold: true, italic: false, caseSensitive: false, words: [] });
    draftRuleIdx = draftRules.length - 1;
    renderRuleList();
  });
  $('btnRuleDel').addEventListener('click', () => {
    if (draftRules.length === 0) return;
    draftRules.splice(draftRuleIdx, 1);
    draftRuleIdx = Math.max(0, Math.min(draftRuleIdx, draftRules.length - 1));
    renderRuleList();
  });
  $('btnRuleUp').addEventListener('click', () => {
    if (draftRuleIdx <= 0) return;
    [draftRules[draftRuleIdx - 1], draftRules[draftRuleIdx]] = [draftRules[draftRuleIdx], draftRules[draftRuleIdx - 1]];
    draftRuleIdx--;
    renderRuleList();
  });
  $('btnRuleDown').addEventListener('click', () => {
    if (draftRuleIdx >= draftRules.length - 1) return;
    [draftRules[draftRuleIdx + 1], draftRules[draftRuleIdx]] = [draftRules[draftRuleIdx], draftRules[draftRuleIdx + 1]];
    draftRuleIdx++;
    renderRuleList();
  });
  $('btnRuleReset').addEventListener('click', () => {
    draftRules = cloneRules(DEFAULT_HIGHLIGHT_RULES);
    draftRuleIdx = 0;
    renderRuleList();
  });
  $('memStops').addEventListener('input', updateStopCount);
  $('btnStopReset').addEventListener('click', () => { $('memStops').value = DEFAULT_STOP_WORDS.join('\n'); updateStopCount(); });
  $('btnStopSort').addEventListener('click', () => {
    const uniq = Array.from(new Set($('memStops').value.split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean))).sort();
    $('memStops').value = uniq.join('\n');
    updateStopCount();
  });
  $('btnCloseSettings').addEventListener('click', closeSettings);
  $('btnSettingsCancel').addEventListener('click', closeSettings);
  $('btnSettingsAbout')?.addEventListener('click', () => actions.openAbout());
  $('btnSettingsOk').addEventListener('click', async () => {
    settings.highlightRules = cloneRules(draftRules);
    settings.stopWords = Array.from(new Set($('memStops').value.split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean)));
    settings.minSearchChars = Math.max(1, Math.min(20, parseInt($('numMinChars').value, 10) || 2));
    settings.debounceMs = Math.max(0, Math.min(3000, parseInt($('numDebounce').value, 10) || 250));
    settings.maxDisplay = Math.max(10, Math.min(5000, parseInt($('numMaxDisplay').value, 10) || 300));
    settings.fontSize = clampFontSize(parseInt($('numFontSize').value, 10) || 15);
    settings.cmpMinShared = Math.max(1, Math.min(50, parseInt($('numMinShared').value, 10) || 4));
    settings.cmpMinPhrase = Math.max(2, Math.min(20, parseInt($('numMinPhrase').value, 10) || 4));
    settings.cmpMaxResults = Math.max(5, Math.min(500, parseInt($('numMaxResults').value, 10) || 50));
    settings.cmpMinVotes = Math.max(-100, Math.min(1000, parseInt($('numMinVotes').value, 10) || 0));
    $('numFontSize').value = settings.fontSize;
    saveSettings(settings);
    await callWorker('setStopWords', { stopWords: settings.stopWords });
    closeSettings();
    applyTheme();
    await selectVerse(curVerse, false);
    if ($('edtSearch').value.trim()) await runSearch();
  });

  // Go To modal
  const submitGoto = async () => {
    const ref = $('edtGoto').value.trim();
    const res = await callWorker('parseRef', { ref });
    if (res.verseIndex >= 0) {
      $('gotoModal').classList.add('hidden');
      selectVerse(res.verseIndex, true);
    } else {
      $('gotoError').textContent = `"${ref}" is not a verse in the King James Bible.`;
    }
  };
  $('btnGotoOk').addEventListener('click', submitGoto);
  $('edtGoto').addEventListener('keydown', e => {
    if (e.key === 'Enter') submitGoto();
    else if (e.key === 'Escape') $('gotoModal').classList.add('hidden');
  });
  $('btnGotoCancel').addEventListener('click', () => $('gotoModal').classList.add('hidden'));
  $('btnCloseGoto').addEventListener('click', () => $('gotoModal').classList.add('hidden'));

  // In-app Info Modal & About Modal
  $('btnInfoOk')?.addEventListener('click', () => $('infoModal').classList.add('hidden'));
  $('btnCloseInfo')?.addEventListener('click', () => $('infoModal').classList.add('hidden'));
  $('btnAboutOk').addEventListener('click', () => $('aboutModal').classList.add('hidden'));
  $('btnCloseAbout').addEventListener('click', () => $('aboutModal').classList.add('hidden'));
  $('aboutModal')?.addEventListener('click', e => {
    if (e.target === $('aboutModal')) $('aboutModal').classList.add('hidden');
  });

  // Desktop Resources Modal (Strong's 1890, Webster 1828, First Mentions, Carols, Shared Verses)
  $('btnCloseResources')?.addEventListener('click', closeDesktopResourcesModal);
  $('btnResourcesOk')?.addEventListener('click', closeDesktopResourcesModal);
  $('resourcesModal')?.addEventListener('click', e => {
    if (e.target === $('resourcesModal')) closeDesktopResourcesModal();
  });
  $('desktopResTabs')?.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.restab;
      if (tab === 'strongs') openDesktopResourcesModal('strongs', { filter: 'verse', query: '' });
      else openDesktopResourcesModal(tab);
    });
  });

  // Share Verse Modal
  $('btnCloseShareVerse')?.addEventListener('click', () => $('shareVerseModal').classList.add('hidden'));
  $('btnShareVerseDone')?.addEventListener('click', () => $('shareVerseModal').classList.add('hidden'));
  $('btnShareVerseNextImg')?.addEventListener('click', async () => {
    const sm = await loadShareModule();
    shareState.photoId = sm.stepSharePhoto(shareState.photoId, 1).id;
    await refreshShareVersePreview();
  });
  $('btnShareVerseCopyUrl')?.addEventListener('click', async () => {
    const url = currentShareUrl();
    await copyTextSafe(url);
    logCurrentVerseShare('copy-link');
    if ($('shareVerseFeedback')) $('shareVerseFeedback').textContent = 'Share link copied!';
    $('statusMain').textContent = `Copied share link for ${curDetail?.ref || ''}`;
  });
  $('btnShareVerseCopyText')?.addEventListener('click', async () => {
    if (!curDetail) return;
    await copyTextSafe(`“${curDetail.text}” — ${curDetail.ref} (KJV)\n${currentShareUrl()}`);
    logCurrentVerseShare('copy-text');
    if ($('shareVerseFeedback')) $('shareVerseFeedback').textContent = 'Verse text & share link copied!';
  });
  $('btnShareVerseNative')?.addEventListener('click', () => {
    performNativeShare($('shareVerseCanvas'), $('shareVerseFeedback'));
  });
  $('btnShareVerseDownload')?.addEventListener('click', async () => {
    if (!curDetail) return;
    try {
      const sm = await loadShareModule();
      const fn = await sm.downloadCanvasPng($('shareVerseCanvas'), curDetail.ref);
      logCurrentVerseShare('download-png');
      if ($('shareVerseFeedback')) $('shareVerseFeedback').textContent = `Saved ${fn}`;
    } catch (err) {
      if ($('shareVerseFeedback')) $('shareVerseFeedback').textContent = err.message;
    }
  });
  $('btnShareVerseCustomize')?.addEventListener('click', () => openVerseImageModal());
  $('btnShareVerseCompare')?.addEventListener('click', () => {
    $('shareVerseModal').classList.add('hidden');
    openCompareForCurrentVerse();
  });

  // Create / Share Verse Image Modal
  $('btnCloseVerseImage')?.addEventListener('click', () => $('verseImageModal').classList.add('hidden'));
  $('btnVerseImageClose')?.addEventListener('click', () => $('verseImageModal').classList.add('hidden'));
  $('btnVerseImageNext')?.addEventListener('click', async () => {
    const sm = await loadShareModule();
    shareState.photoId = sm.stepSharePhoto(shareState.photoId, 1).id;
    syncVerseImageControls();
    await refreshVerseImagePreview();
  });
  $('selShareFont')?.addEventListener('change', async () => {
    shareState.fontId = $('selShareFont').value;
    await refreshVerseImagePreview();
  });
  $('shareSizeBtns')?.querySelectorAll('[data-shsize]').forEach(btn => {
    btn.addEventListener('click', async () => {
      shareState.sizeId = btn.dataset.shsize;
      syncVerseImageControls();
      await refreshVerseImagePreview();
    });
  });
  $('shareScrimBtns')?.querySelectorAll('[data-shscrim]').forEach(btn => {
    btn.addEventListener('click', async () => {
      shareState.scrim = btn.dataset.shscrim;
      syncVerseImageControls();
      await refreshVerseImagePreview();
    });
  });
  $('rngShareScale')?.addEventListener('input', async () => {
    shareState.fontScale = parseInt($('rngShareScale').value, 10) || 100;
    if ($('lblShareScale')) $('lblShareScale').textContent = `${shareState.fontScale}%`;
    await refreshVerseImagePreview();
  });
  $('btnVerseImageCopyUrl')?.addEventListener('click', async () => {
    const url = currentShareUrl();
    await copyTextSafe(url);
    logCurrentVerseShare('copy-image-link');
    if ($('verseImageFeedback')) $('verseImageFeedback').textContent = 'Share link copied!';
    $('statusMain').textContent = `Copied share image link for ${curDetail?.ref || ''}`;
  });
  $('btnVerseImageShare')?.addEventListener('click', () => {
    performNativeShare($('verseImageCanvas'), $('verseImageFeedback'));
  });
  $('btnVerseImageDownload')?.addEventListener('click', async () => {
    if (!curDetail) return;
    try {
      const sm = await loadShareModule();
      const fn = await sm.downloadCanvasPng($('verseImageCanvas'), curDetail.ref);
      logCurrentVerseShare('download-png');
      if ($('verseImageFeedback')) $('verseImageFeedback').textContent = `Saved ${fn}`;
    } catch (err) {
      if ($('verseImageFeedback')) $('verseImageFeedback').textContent = err.message;
    }
  });

  // Import settings JSON (merges sync-ready bookmarks, highlights & progress cleanly)
  $('fileImportSettings').addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
      if (f.size > MAX_IMPORT_BYTES) {
        throw new Error('Settings file is too large (maximum 2 MB).');
      }
      const imported = JSON.parse(await f.text());
      if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
        throw new Error('Settings file must contain a JSON object.');
      }
      const { syncSnapshot, ...restSettings } = imported;
      if (syncSnapshot && typeof syncSnapshot === 'object' && !Array.isArray(syncSnapshot)) {
        mergeSyncSnapshot(syncStore, syncSnapshot);
        updatePrayerSavedUI();
      }
      settings = sanitizeSettings(restSettings);
      ensureUserCollections();
      touchSettings(syncStore);
      saveSettings(settings);
      await callWorker('setStopWords', { stopWords: settings.stopWords });
      applyTheme();
      applyLayout();
      await selectVerse(curVerse, false);
    } catch (err) {
      showInfoModal('Import Failed', 'Could not import settings: ' + err.message);
    }
    e.target.value = '';
  });

  // Global keyboard shortcuts
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if ($('resourcesModal') && !$('resourcesModal').classList.contains('hidden')) {
        e.preventDefault();
        closeDesktopResourcesModal();
        return;
      }
      if ($('aboutModal') && !$('aboutModal').classList.contains('hidden')) {
        e.preventDefault();
        $('aboutModal').classList.add('hidden');
        return;
      }
      if ($('infoModal') && !$('infoModal').classList.contains('hidden')) {
        e.preventDefault();
        $('infoModal').classList.add('hidden');
        return;
      }
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); closeStartScreen(); actions.focusSearch(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); actions.toggleSaveVerse(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); settings.darkMode = !settings.darkMode; saveSettings(settings); applyTheme(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'g') { e.preventDefault(); actions.goTo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'p') { e.preventDefault(); actions.exportPdf(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'e') { e.preventDefault(); actions.exportTxt(); }
    else if (e.key === 'F2') { e.preventDefault(); actions.openSettings(); }
    else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); actions.prevVerse(); }
    else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); actions.nextVerse(); }
    else if (e.ctrlKey && e.key === 'ArrowLeft') { e.preventDefault(); actions.prevChapter(); }
    else if (e.ctrlKey && e.key === 'ArrowRight') { e.preventDefault(); actions.nextChapter(); }
  });

  // Browser Back / Forward support for /#/book/chapter/verse(?img=...) hash URLs
  window.addEventListener('hashchange', async () => {
    if (!bibleMeta) return;
    const rawHash = window.location.hash;
    const route = parseHashRoute(rawHash);
    if (!route.pathPart) return;
    const vIdx = await resolveHashVerse(rawHash);
    if (vIdx >= 0) {
      if (vIdx !== curVerse) {
        suppressHashSync = true;
        try {
          closeStartScreen();
          await selectVerse(vIdx, true);
          if (isMobileView()) setMetroPivot('read');
        } finally {
          suppressHashSync = false;
        }
      }
      if (route.s || route.img) {
        const sm = await loadShareModule();
        const resolved = resolveShareRoute(sm, route);
        if (resolved) openShareVerseModal(resolved);
      }
    } else {
      const msg = describeInvalidHashRef(rawHash, curDetail?.ref || '');
      const goodHash = buildVerseHash(curDetail);
      if (goodHash) history.replaceState(null, '', goodHash);
      if (msg) {
        $('statusMain').textContent = msg;
        showInfoModal('Verse Not Found', msg);
      }
    }
  });
}

function renderInstantVerseOfDay() {
  // Always populate the bundled Verse of the Day in < 1 ms (even before KJV.txt loads
  // and even if the desktop top banner was dismissed).
  const entry = verseOfDayEntry(new Date());
  votdInfo = { ref: entry.ref, text: entry.text };
  $('votdText').innerHTML = `<strong>Verse of the Day (${escapeHtml(entry.ref)}):</strong> &ldquo;${escapeHtml(entry.text)}&rdquo;`;
  $('votdText').title = `${entry.ref}\n${entry.text}\n(Click to read and compare)`;
  $('votdBar').classList.toggle('hidden', !settings.showVerseOfDay);
  updateStartScreenTiles();
}

async function updateVerseOfDay() {
  renderInstantVerseOfDay();
  if (!bibleMeta || !votdInfo) return;
  try {
    const parsed = await callWorker('parseRef', { ref: votdInfo.ref });
    if (parsed.verseIndex >= 0) votdVerse = parsed.verseIndex;
  } catch {
    // Keep bundled fallback verse visible even if worker lookup fails
  }
}

function dismissBootSplash() {
  document.documentElement.dataset.booting = '0';
  const el = $('bootSplash');
  if (!el || el.classList.contains('done') || el.classList.contains('fade-out')) return;
  el.classList.add('fade-out');
  setTimeout(() => el.classList.add('done'), 240);
}

// ---- Boot (Two-Phase Fast Paint + Bulletproof Error Handling) ----
async function boot() {
  try {
    // Consume the <link rel="preload" href="data/KJV.txt" as="fetch" crossorigin> from <head>
    // immediately on the main thread (1 network fetch total) and transfer zero-copy to the worker.
    const kjvUrl = new URL('../data/KJV.txt', import.meta.url).href;
    const kjvBufPromise = fetch(kjvUrl, { mode: 'cors', credentials: 'same-origin' })
      .then(res => {
        if (!res.ok) throw new Error(`Could not load KJV.txt (${res.status})`);
        return res.arrayBuffer();
      });

    wireUI();
    applyTheme();
    applyLayout();
    renderInstantVerseOfDay();
    if (isMobileView()) setMetroPivot('start', { instant: true });
    else setMetroPivot('read', { instant: true });

    const rawInitialHash = window.location.hash;
    const initialRoute = parseHashRoute(rawInitialHash);
    const hashRef = hashToRefString(rawInitialHash);
    const kjvBuffer = await kjvBufPromise;

    // Phase 1: Single worker round-trip parses KJV.txt (zero-copy ArrayBuffer), resolves VOTD & start verse,
    // and returns initial chapter (xrefs.bin streams in the background and updates via 'xrefsReady')
    bibleMeta = await callWorker('init', {
      kjvBuffer,
      stopWords: settings.stopWords,
      votdRef: votdInfo ? votdInfo.ref : '',
      hashRef,
      lastBook: settings.lastBook,
      lastChapter: settings.lastChapter,
      lastVerse: settings.lastVerse
    }, [kjvBuffer]);

    if (bibleMeta.votdVerseIndex >= 0) votdVerse = bibleMeta.votdVerseIndex;
    const startV = bibleMeta.startVerseIndex >= 0 ? bibleMeta.startVerseIndex : 0;
    const fromHash = !!bibleMeta.resolvedFromHash;

    $('statusMain').textContent = `Loaded ${fmtNum(bibleMeta.verseCount)} verses, ${fmtNum(bibleMeta.totalTokens)} words (${bibleMeta.loadMs} ms) — loading cross references…`;
    buildTreeRoot();

    if (fromHash && isMobileView()) {
      // Direct shared link (e.g. /#/john/3/16?img=...) opens straight to the verse on mobile
      closeStartScreen();
      setMetroPivot('read', { instant: true });
    }
    if (settings.lastQuery) $('edtSearch').value = settings.lastQuery;

    // Immediately paint the readable chapter and dismiss #bootSplash before heavier compare/counts run
    const iv = bibleMeta.initialVerse;
    if (iv && iv.chapter) {
      chapterCache.set(iv.chapterIndex, iv.chapter);
      curVerse = startV;
      curDetail = {
        ...iv,
        similar: [],
        phrases: [],
        xrefs: [],
        verseWords: [],
        numberRows: [],
        compareHighlightWords: [],
        verseStats: null,
        elapsedMs: 0
      };
      document.title = `KJV Truth - ${iv.ref}`;
      $('statusVerse').textContent = iv.ref;
      if ($('metroVerseRef')) $('metroVerseRef').textContent = iv.ref;
      updateSaveVerseButton();
      renderReader();
      await revealVerseInTree(startV, true);
      updateTreeNodeIcons();
    }

    updateStartScreenTiles();
    dismissBootSplash();

    // Phase 2: Populate Compare, Words in Verse, Numbers (3 & 7), Counts, and optional saved Search in background
    suppressHashSync = fromHash;
    try {
      await selectVerse(startV, false, { preserveReaderIfSame: true });
    } finally {
      suppressHashSync = false;
    }
    if ($('edtSearch').value.trim()) await runSearch();
    updateStartScreenTiles();

    if (fromHash && (initialRoute.s || initialRoute.img)) {
      const sm = await loadShareModule();
      const resolved = resolveShareRoute(sm, initialRoute);
      if (resolved) openShareVerseModal(resolved);
    } else if (initialRoute.pathPart && !fromHash) {
      const msg = describeInvalidHashRef(rawInitialHash, curDetail?.ref || 'Genesis 1:1');
      const goodHash = buildVerseHash(curDetail);
      if (goodHash) history.replaceState(null, '', goodHash);
      if (msg) {
        $('statusMain').textContent = msg;
        showInfoModal('Verse Not Found', msg);
      }
    }
  } catch (err) {
    dismissBootSplash();
    $('readerHeader').textContent = 'Error loading KJV Truth';
    $('readerBody').innerHTML = `
      <div class="empty-msg">
        <p><strong>Could not load the King James Bible engine.</strong></p>
        <p>${escapeHtml(err?.message || String(err))}</p>
        <p><button class="btn btn-accent" id="btnRetryBoot" type="button">Reload KJV Truth</button></p>
      </div>`;
    $('btnRetryBoot')?.addEventListener('click', () => window.location.reload());
    $('statusMain').textContent = 'Load failed: ' + (err?.message || String(err));
  }
}

// Register Offline-First PWA Service Worker
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in private browsing or restricted contexts
    });
  });
}

boot();
registerServiceWorker();
