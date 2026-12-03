// settings.js - User preferences, highlight rules, and stop words persisted in localStorage.

export const STORAGE_KEY = 'kjvtruth_web_settings_v1';

export const DEFAULT_STOP_WORDS = [
  'a','an','and','are','as','at','be','been','but','by','for','from','had','hast','hath','have',
  'he','her','him','his','i','if','in','into','is','it','its','me','my','not','o','of','on','or',
  'our','shall','she','so','than','that','the','thee','their','them','then','there','these','they',
  'thine','this','those','thou','thy','to','unto','up','us','was','we','were','which','who','will',
  'with','ye','you','your'
];

export const DEFAULT_HIGHLIGHT_RULES = [
  {
    name: 'God / LORD',
    enabled: true,
    color: '#B00020',
    bold: true,
    italic: false,
    caseSensitive: false,
    words: ['God','LORD','Lord','Jehovah','Almighty','Most High','Holy One','Elohim','Adonai','Father','Creator','Lord God','Ancient of days']
  },
  {
    name: 'Jesus Christ',
    enabled: true,
    color: '#0B5DAA',
    bold: true,
    italic: false,
    caseSensitive: false,
    words: ['Jesus','Christ','Messiah','Messias','Saviour','Redeemer','Immanuel','Emmanuel','Son of God','Son of man','Lamb of God','Word of God','Jesus Christ','Christ Jesus','Lord Jesus','King of kings','Lord of lords','Alpha','Omega']
  },
  {
    name: 'Holy Spirit',
    enabled: true,
    color: '#6A1B9A',
    bold: true,
    italic: false,
    caseSensitive: false,
    words: ['Holy Ghost','Holy Spirit','Spirit of God','Spirit of the LORD','Comforter','Spirit of truth']
  },
  {
    name: 'Patriarchs and prophets',
    enabled: true,
    color: '#8A5A00',
    bold: false,
    italic: false,
    caseSensitive: false,
    words: ['Adam','Eve','Noah','Abraham','Abram','Sarah','Isaac','Jacob','Israel','Joseph','Moses','Aaron','Joshua','Samuel','David','Solomon','Elijah','Elisha','Isaiah','Jeremiah','Ezekiel','Daniel','Jonah']
  },
  {
    name: 'Apostles and disciples',
    enabled: true,
    color: '#00695C',
    bold: false,
    italic: false,
    caseSensitive: false,
    words: ['Peter','Simon','Andrew','James','John','Philip','Bartholomew','Thomas','Matthew','Thaddaeus','Judas','Matthias','Paul','Saul','Barnabas','Timothy','Titus','Mary','Martha','Lazarus','Stephen']
  },
  {
    name: 'Adversary',
    enabled: true,
    color: '#37474F',
    bold: true,
    italic: false,
    caseSensitive: false,
    words: ['Satan','Devil','Lucifer','Beelzebub','Belial','Serpent','Antichrist']
  }
];

export function cloneRules(rules) {
  return rules.map(r => ({ ...r, words: [...r.words] }));
}

export function defaultSettings() {
  return {
    // Search options
    searchAsYouType: true,
    minSearchChars: 2,
    debounceMs: 250,
    mode: 'all',          // 'all' | 'any' | 'phrase'
    scope: 'bible',       // 'bible' | 'ot' | 'nt' | 'book' | 'chapter'
    caseSensitive: false,
    wholeWords: true,
    includeStopWords: false,
    includePossessives: true,
    includeSupplied: true,
    highlightFirstInTree: true,
    autoExpandTree: true,
    maxDisplay: 300,
    // Compare options
    cmpIncludeStopWords: false,
    cmpIncludeSupplied: true,
    cmpOtherTestament: false,
    cmpMinShared: 4,
    cmpMinPhrase: 4,
    cmpMaxResults: 50,
    cmpMinVotes: 0,
    // View & Metro Shell
    highlightNames: true,
    darkMode: false,
    showVerseOfDay: true,
    metroAccent: 'cobalt',     // cobalt | emerald | crimson | amber | teal | indigo | sienna | steel
    shellBackdrop: 'photo',    // photo | solid
    fontSize: 15,
    // Layout (persisted splitter positions & active tabs)
    treeWidth: 280,
    wordsPanelWidth: 320,
    bottomHeight: 240,
    readerHeight: 230,
    activeResultTab: 'similar',
    activeStatsTab: 'summary',
    // Reading state & personal journey
    lastBook: 0,
    lastChapter: 1,
    lastVerse: 1,
    lastQuery: '',
    savedVerses: [],           // array of verse refs e.g. ["1 John 1:9", "Psalm 23:1"]
    chaptersRead: [],          // array of chapter indices 0..1188
    // Editable lists
    stopWords: [...DEFAULT_STOP_WORDS],
    highlightRules: cloneRules(DEFAULT_HIGHLIGHT_RULES)
  };
}

const VALID_MODES = new Set(['all', 'any', 'phrase']);
const VALID_SCOPES = new Set(['bible', 'ot', 'nt', 'book', 'chapter']);
const VALID_ACCENTS = new Set(['cobalt', 'emerald', 'crimson', 'amber', 'teal', 'indigo', 'sienna', 'steel']);
const VALID_BACKDROPS = new Set(['photo', 'solid']);
const VALID_RESULT_TABS = new Set(['similar', 'phrases', 'xrefs', 'search']);
const VALID_STATS_TABS = new Set(['summary', 'books', 'chapters', 'numbers']);

function sanitizeHex(hex, fallback = '#B00020') {
  const s = typeof hex === 'string' ? hex.trim() : '';
  return /^#[0-9a-f]{6}$/i.test(s) ? s : fallback;
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeHighlightRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return cloneRules(DEFAULT_HIGHLIGHT_RULES);
  }
  const clean = [];
  for (const r of rules.slice(0, 64)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const words = Array.isArray(r.words)
      ? r.words.filter(w => typeof w === 'string').map(w => w.trim()).filter(Boolean).slice(0, 500)
      : [];
    clean.push({
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : `Group ${clean.length + 1}`,
      enabled: Boolean(r.enabled),
      color: sanitizeHex(r.color, '#B00020'),
      bold: Boolean(r.bold),
      italic: Boolean(r.italic),
      caseSensitive: Boolean(r.caseSensitive),
      words
    });
  }
  return clean.length > 0 ? clean : cloneRules(DEFAULT_HIGHLIGHT_RULES);
}

export function sanitizeSettings(raw) {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const merged = { ...base };
  for (const key of Object.keys(base)) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) {
      merged[key] = raw[key];
    }
  }

  // Booleans
  for (const k of [
    'searchAsYouType', 'caseSensitive', 'wholeWords', 'includeStopWords',
    'includePossessives', 'includeSupplied', 'highlightFirstInTree', 'autoExpandTree',
    'cmpIncludeStopWords', 'cmpIncludeSupplied', 'cmpOtherTestament',
    'highlightNames', 'darkMode', 'showVerseOfDay'
  ]) {
    merged[k] = Boolean(merged[k]);
  }

  // Allowlisted enums
  merged.mode = VALID_MODES.has(merged.mode) ? merged.mode : base.mode;
  merged.scope = VALID_SCOPES.has(merged.scope) ? merged.scope : base.scope;
  merged.metroAccent = VALID_ACCENTS.has(merged.metroAccent) ? merged.metroAccent : base.metroAccent;
  merged.shellBackdrop = VALID_BACKDROPS.has(merged.shellBackdrop) ? merged.shellBackdrop : base.shellBackdrop;
  merged.activeResultTab = VALID_RESULT_TABS.has(merged.activeResultTab) ? merged.activeResultTab : base.activeResultTab;
  merged.activeStatsTab = VALID_STATS_TABS.has(merged.activeStatsTab) ? merged.activeStatsTab : base.activeStatsTab;

  // Clamped numeric bounds
  merged.minSearchChars = clampInt(merged.minSearchChars, 1, 10, base.minSearchChars);
  merged.debounceMs = clampInt(merged.debounceMs, 0, 2000, base.debounceMs);
  merged.maxDisplay = clampInt(merged.maxDisplay, 10, 2000, base.maxDisplay);
  merged.cmpMinShared = clampInt(merged.cmpMinShared, 1, 20, base.cmpMinShared);
  merged.cmpMinPhrase = clampInt(merged.cmpMinPhrase, 2, 20, base.cmpMinPhrase);
  merged.cmpMaxResults = clampInt(merged.cmpMaxResults, 5, 500, base.cmpMaxResults);
  merged.cmpMinVotes = clampInt(merged.cmpMinVotes, 0, 500, base.cmpMinVotes);
  merged.fontSize = clampInt(merged.fontSize, 11, 28, base.fontSize);
  merged.treeWidth = clampInt(merged.treeWidth, 140, 700, base.treeWidth);
  merged.wordsPanelWidth = clampInt(merged.wordsPanelWidth, 160, 700, base.wordsPanelWidth);
  merged.bottomHeight = clampInt(merged.bottomHeight, 120, 700, base.bottomHeight);
  merged.readerHeight = clampInt(merged.readerHeight, 120, 700, base.readerHeight);
  merged.lastBook = clampInt(merged.lastBook, 0, 65, base.lastBook);
  merged.lastChapter = clampInt(merged.lastChapter, 1, 150, base.lastChapter);
  merged.lastVerse = clampInt(merged.lastVerse, 1, 176, base.lastVerse);

  // Strings & collections
  merged.lastQuery = typeof merged.lastQuery === 'string' ? merged.lastQuery.slice(0, 200) : '';
  merged.savedVerses = Array.isArray(merged.savedVerses)
    ? Array.from(new Set(merged.savedVerses.filter(v => typeof v === 'string' && v.trim()).map(v => v.trim().slice(0, 60)))).slice(0, 5000)
    : [];
  merged.chaptersRead = Array.isArray(merged.chaptersRead)
    ? Array.from(new Set(merged.chaptersRead.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < 1189))).sort((a, b) => a - b)
    : [];

  if (Array.isArray(merged.stopWords)) {
    const stops = Array.from(new Set(merged.stopWords.filter(w => typeof w === 'string').map(w => w.trim().toLowerCase()).filter(Boolean))).slice(0, 1000);
    merged.stopWords = stops.length > 0 ? stops : [...DEFAULT_STOP_WORDS];
  } else {
    merged.stopWords = [...DEFAULT_STOP_WORDS];
  }

  merged.highlightRules = sanitizeHighlightRules(merged.highlightRules);
  return merged;
}

export function loadSettings() {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return base;
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // ignore storage quota errors
  }
}

export function parseWordsText(text) {
  return text
    .replace(/\r?\n/g, ';')
    .replace(/,/g, ';')
    .split(';')
    .map(w => w.trim())
    .filter(Boolean);
}

export function formatWordsText(words) {
  return (words || []).join('; ');
}
