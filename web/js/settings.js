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

export function loadSettings() {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw);
    const merged = { ...base, ...saved };
    if (!Array.isArray(merged.stopWords) || merged.stopWords.length === 0) {
      merged.stopWords = [...DEFAULT_STOP_WORDS];
    }
    if (!Array.isArray(merged.highlightRules) || merged.highlightRules.length === 0) {
      merged.highlightRules = cloneRules(DEFAULT_HIGHLIGHT_RULES);
    }
    return merged;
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
