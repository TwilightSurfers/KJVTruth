// tiles.js - Curated non-religious nature/wildlife photo pack, Windows Phone Metro accents,
// and extensible ecosystem tile registry for KJV Truth v2.0.

export const METRO_ACCENTS = [
  { id: 'cobalt',  name: 'Cobalt',  hex: '#1BA1E2', alt: '#147DB0', soft: 'rgba(27, 161, 226, 0.16)',  tint: 'rgba(27, 161, 226, 0.62)' },
  { id: 'emerald', name: 'Emerald', hex: '#008A00', alt: '#006800', soft: 'rgba(0, 138, 0, 0.16)',     tint: 'rgba(0, 138, 0, 0.62)' },
  { id: 'crimson', name: 'Crimson', hex: '#A20025', alt: '#7D001C', soft: 'rgba(162, 0, 37, 0.16)',    tint: 'rgba(162, 0, 37, 0.62)' },
  { id: 'amber',   name: 'Amber',   hex: '#F0A30A', alt: '#BD7E06', soft: 'rgba(240, 163, 10, 0.18)',  tint: 'rgba(210, 138, 0, 0.64)' },
  { id: 'teal',    name: 'Teal',    hex: '#00ABA9', alt: '#008280', soft: 'rgba(0, 171, 169, 0.16)',   tint: 'rgba(0, 171, 169, 0.62)' },
  { id: 'indigo',  name: 'Indigo',  hex: '#6A00FF', alt: '#5100C4', soft: 'rgba(106, 0, 255, 0.16)',   tint: 'rgba(106, 0, 255, 0.60)' },
  { id: 'sienna',  name: 'Sienna',  hex: '#A0522D', alt: '#7C3E21', soft: 'rgba(160, 82, 45, 0.16)',   tint: 'rgba(160, 82, 45, 0.64)' },
  { id: 'steel',   name: 'Steel',   hex: '#647687', alt: '#4C5B69', soft: 'rgba(100, 118, 135, 0.18)', tint: 'rgba(100, 118, 135, 0.64)' }
];

// 100% non-religious serene nature, landscape, sky, water, and wildlife backdrops
export const TILE_PHOTOS = [
  {
    id: 'mountains-dawn',
    file: 'img/tiles/mountains-dawn.jpg',
    label: 'Alpine Dawn',
    keywords: ['mountain', 'mountains', 'hill', 'hills', 'rock', 'high', 'strength', 'refuge', 'tower', 'valley', 'mount']
  },
  {
    id: 'mountain-lake',
    file: 'img/tiles/mountain-lake.jpg',
    label: 'Still Waters',
    keywords: ['still', 'peace', 'rest', 'calm', 'lake', 'quiet', 'comfort', 'care', 'careth', 'soul', 'refresh']
  },
  {
    id: 'calm-ocean',
    file: 'img/tiles/calm-ocean.jpg',
    label: 'Deep Horizon',
    keywords: ['sea', 'seas', 'ocean', 'deep', 'waves', 'flood', 'shores', 'horizon', 'earth', 'world', 'eternal']
  },
  {
    id: 'forest-stream',
    file: 'img/tiles/forest-stream.jpg',
    label: 'Woodland Stream',
    keywords: ['water', 'waters', 'river', 'rivers', 'stream', 'brook', 'fountain', 'well', 'thirst', 'drink', 'wash', 'cleanse']
  },
  {
    id: 'sunlit-woods',
    file: 'img/tiles/sunlit-woods.jpg',
    label: 'Sunlit Cedars',
    keywords: ['tree', 'trees', 'cedar', 'wood', 'woods', 'forest', 'branch', 'vine', 'root', 'fruit', 'planted', 'leaf']
  },
  {
    id: 'wildflower-meadow',
    file: 'img/tiles/wildflower-meadow.jpg',
    label: 'Wildflower Meadow',
    keywords: ['field', 'grass', 'flower', 'flowers', 'lily', 'lilies', 'meadow', 'pasture', 'green', 'harvest', 'seed', 'sow', 'bloom']
  },
  {
    id: 'starry-night',
    file: 'img/tiles/starry-night.jpg',
    label: 'Starry Sky',
    keywords: ['star', 'stars', 'night', 'moon', 'heaven', 'heavens', 'firmament', 'darkness', 'watch', 'sleep', 'dream']
  },
  {
    id: 'golden-clouds',
    file: 'img/tiles/golden-clouds.jpg',
    label: 'Morning Sky',
    keywords: ['light', 'morning', 'day', 'sun', 'dawn', 'cloud', 'clouds', 'sky', 'shine', 'bright', 'glory', 'lamp', 'hope']
  },
  {
    id: 'soaring-eagle',
    file: 'img/tiles/soaring-eagle.jpg',
    label: 'Soaring Eagle',
    keywords: ['eagle', 'eagles', 'wings', 'wing', 'fly', 'mount', 'renew', 'wind', 'run', 'weary', 'faint', 'courage']
  },
  {
    id: 'meadow-deer',
    file: 'img/tiles/meadow-deer.jpg',
    label: 'Morning Clearing',
    keywords: ['deer', 'hart', 'hind', 'sheep', 'flock', 'lamb', 'shepherd', 'gentle', 'meek', 'lead', 'leadeth', 'feet']
  },
  {
    id: 'dawn-birds',
    file: 'img/tiles/dawn-birds.jpg',
    label: 'Dawn Songbirds',
    keywords: ['bird', 'birds', 'sparrow', 'dove', 'fowl', 'sing', 'song', 'joy', 'glad', 'rejoice', 'voice', 'heart', 'love']
  },
  {
    id: 'quiet-desert',
    file: 'img/tiles/quiet-desert.jpg',
    label: 'Quiet Trail',
    keywords: ['desert', 'wilderness', 'sand', 'way', 'path', 'paths', 'road', 'walk', 'journey', 'steps', 'guide', 'trust']
  }
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0);
}

/**
 * Deterministically picks a serene non-religious nature UI backdrop for a verse
 * from the 12 UI-reserved TILE_PHOTOS, ensuring all 12 rotate cleanly across slots.
 */
export function matchPhotoForVerse(ref = '', text = '', slotOffset = 0) {
  const words = new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
  const start = ((hashString(ref || text || 'kjvtruth') + Math.max(0, slotOffset | 0)) % TILE_PHOTOS.length);
  let best = null;
  let bestScore = 0;
  for (let i = 0; i < TILE_PHOTOS.length; i++) {
    const photo = TILE_PHOTOS[(start + i) % TILE_PHOTOS.length];
    let score = 0;
    for (const kw of photo.keywords) {
      if (words.has(kw)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = photo;
    }
  }
  if (best) return best;
  return TILE_PHOTOS[start];
}

/**
 * Returns one of the 12 UI-reserved TILE_PHOTOS by rotation index (guaranteed full 12-photo rotation).
 */
export function getRotatedTilePhoto(index = 0) {
  const n = TILE_PHOTOS.length;
  const i = ((Number(index) || 0) % n + n) % n;
  return TILE_PHOTOS[i];
}

export function getAccentTheme(accentId) {
  return METRO_ACCENTS.find(a => a.id === accentId) || METRO_ACCENTS[0];
}

export function getAccentHex(accentId) {
  return getAccentTheme(accentId).hex;
}

/**
 * Extensible Ecosystem Tile Registry — add future free KJV Truth modules here
 * (Bible Studies, Hebrew & Greek Lessons, Reading Plans, Topical Guides, etc.).
 */
export const ECOSYSTEM_MODULES = [
  {
    id: 'studies',
    title: 'Bible Studies',
    subtitle: 'Free guided studies',
    badge: 'Soon',
    photo: 'img/tiles/sunlit-woods.jpg',
    description: 'Structured book-by-book and topical KJV Bible studies are planned for the KJV Truth ecosystem.'
  },
  {
    id: 'languages',
    title: 'Language Lessons',
    subtitle: 'Biblical Hebrew & Greek',
    badge: 'Soon',
    photo: 'img/tiles/quiet-desert.jpg',
    description: 'Free introductory Hebrew & Koine Greek word-study lessons that tie directly into KJV Truth search & counts.'
  }
];
