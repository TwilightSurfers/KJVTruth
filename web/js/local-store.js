// local-store.js - Local-first, sync-ready device store for KJV Truth.
// Persists reading progress, bookmarks, per-verse color highlights, and sync timestamps
// in browser storage so everything works offline without an account and merges cleanly
// with Cloudflare D1 once the user signs in.

export const SYNC_STORE_KEY = 'kjvtruth_sync_store_v1';

export const VERSE_HIGHLIGHT_COLORS = [
  { id: 'gold',   name: 'Gold',   swatch: '#F0A30A' },
  { id: 'mint',   name: 'Mint',   swatch: '#008A00' },
  { id: 'sky',    name: 'Sky',    swatch: '#1BA1E2' },
  { id: 'rose',   name: 'Rose',   swatch: '#D83B5B' },
  { id: 'violet', name: 'Violet', swatch: '#7B3FE4' }
];

const VALID_COLORS = new Set(VERSE_HIGHLIGHT_COLORS.map(c => c.id));

function emptyStore() {
  return {
    schemaVersion: 1,
    dirty: false,
    lastSyncedAt: 0,
    settingsUpdatedAt: 0,
    progress: {
      chaptersRead: {},   // { "0": 1700000000000, ... }
      lastBook: 0,
      lastChapter: 1,
      lastVerse: 1,
      updatedAt: 0
    },
    bookmarks: {},        // { "John 3:16": { ref, updatedAt, deleted?: true } }
    highlights: {}        // { "John 3:16": { ref, color, updatedAt, deleted?: true } }
  };
}

export function loadSyncStore(legacySettings = null) {
  let store = emptyStore();
  let existed = false;
  try {
    const raw = localStorage.getItem(SYNC_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        existed = true;
        store = {
          ...store,
          ...parsed,
          progress: {
            ...store.progress,
            ...(parsed.progress || {}),
            chaptersRead: { ...((parsed.progress && parsed.progress.chaptersRead) || {}) }
          },
          bookmarks: { ...(parsed.bookmarks || {}) },
          highlights: { ...(parsed.highlights || {}) }
        };
      }
    }
  } catch {
    // Private-mode or corrupted storage; fall back to clean store
  }

  // One-time seamless migration from legacy settings (zero data loss on upgrade)
  if (!existed && legacySettings) {
    const now = Date.now();
    if (Array.isArray(legacySettings.chaptersRead)) {
      for (const ci of legacySettings.chaptersRead) {
        if (typeof ci === 'number' && ci >= 0 && ci < 1189) {
          store.progress.chaptersRead[String(ci)] = now;
        }
      }
    }
    if (Array.isArray(legacySettings.savedVerses)) {
      legacySettings.savedVerses.forEach((ref, idx) => {
        if (ref && typeof ref === 'string') {
          store.bookmarks[ref] = { ref, updatedAt: now - idx };
        }
      });
    }
    if (typeof legacySettings.lastBook === 'number') {
      store.progress.lastBook = legacySettings.lastBook;
      store.progress.lastChapter = legacySettings.lastChapter || 1;
      store.progress.lastVerse = legacySettings.lastVerse || 1;
      store.progress.updatedAt = now;
    }
    store.settingsUpdatedAt = now;
    saveSyncStore(store);
  }
  return store;
}

export function saveSyncStore(store) {
  try {
    localStorage.setItem(SYNC_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function getVerseHighlight(store, ref) {
  if (!store || !ref) return null;
  const rec = store.highlights[ref];
  if (!rec || rec.deleted || !VALID_COLORS.has(rec.color)) return null;
  return rec.color;
}

export function setVerseHighlight(store, ref, color) {
  if (!store || !ref) return null;
  const now = Date.now();
  const cur = getVerseHighlight(store, ref);
  // Tapping the same color again clears the highlight
  const nextColor = (color && VALID_COLORS.has(color) && color !== cur) ? color : null;
  if (nextColor) {
    store.highlights[ref] = { ref, color: nextColor, updatedAt: now };
  } else {
    store.highlights[ref] = { ref, color: null, updatedAt: now, deleted: true };
  }
  store.dirty = true;
  saveSyncStore(store);
  return nextColor;
}

export function listActiveHighlights(store) {
  if (!store) return [];
  return Object.values(store.highlights)
    .filter(r => r && !r.deleted && VALID_COLORS.has(r.color))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function isBookmarked(store, ref) {
  if (!store || !ref) return false;
  const rec = store.bookmarks[ref];
  return Boolean(rec && !rec.deleted);
}

export function setBookmark(store, ref, saved) {
  if (!store || !ref) return false;
  const now = Date.now();
  if (saved) {
    store.bookmarks[ref] = { ref, updatedAt: now };
  } else {
    store.bookmarks[ref] = { ref, updatedAt: now, deleted: true };
  }
  store.dirty = true;
  saveSyncStore(store);
  return !!saved;
}

export function listActiveBookmarks(store) {
  if (!store) return [];
  return Object.values(store.bookmarks)
    .filter(r => r && !r.deleted && r.ref)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .map(r => r.ref);
}

export function markChapterVisited(store, chapterIndex) {
  if (!store || typeof chapterIndex !== 'number' || chapterIndex < 0) return false;
  const key = String(chapterIndex);
  if (store.progress.chaptersRead[key]) return false;
  store.progress.chaptersRead[key] = Date.now();
  store.dirty = true;
  saveSyncStore(store);
  return true;
}

export function listChaptersRead(store) {
  if (!store) return [];
  return Object.keys(store.progress.chaptersRead)
    .map(k => Number(k))
    .filter(n => Number.isInteger(n) && n >= 0 && n < 1189)
    .sort((a, b) => a - b);
}

export function updateLastPosition(store, book, chapter, verse) {
  if (!store) return;
  const changed =
    store.progress.lastBook !== book ||
    store.progress.lastChapter !== chapter ||
    store.progress.lastVerse !== verse;
  if (!changed) return;
  store.progress.lastBook = book;
  store.progress.lastChapter = chapter;
  store.progress.lastVerse = verse;
  store.progress.updatedAt = Date.now();
  store.dirty = true;
  saveSyncStore(store);
}

export function touchSettings(store) {
  if (!store) return;
  store.settingsUpdatedAt = Date.now();
  store.dirty = true;
  saveSyncStore(store);
}

/**
 * Produces a portable sync payload for Cloudflare D1 sync (Step 3) and local JSON backups.
 */
export function exportSyncSnapshot(store, settings = null) {
  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    settingsUpdatedAt: store.settingsUpdatedAt || 0,
    progress: {
      chaptersRead: { ...store.progress.chaptersRead },
      lastBook: store.progress.lastBook,
      lastChapter: store.progress.lastChapter,
      lastVerse: store.progress.lastVerse,
      updatedAt: store.progress.updatedAt || 0
    },
    bookmarks: { ...store.bookmarks },
    highlights: { ...store.highlights },
    ...(settings ? { settings } : {})
  };
}

/**
 * Deterministically merges a remote/imported snapshot into the local store:
 * - chaptersRead: set union (never loses read chapters from either device)
 * - bookmarks & highlights: per-ref last-write-wins with delete tombstones
 * - lastPosition: most recently updated reading position wins
 */
export function mergeSyncSnapshot(store, remote) {
  if (!store || !remote || typeof remote !== 'object') {
    return { changed: false, remoteSettingsNewer: false };
  }
  let changed = false;

  // 1. Union of chaptersRead
  const remoteChaps = remote.progress?.chaptersRead || {};
  for (const [k, ts] of Object.entries(remoteChaps)) {
    const localTs = store.progress.chaptersRead[k] || 0;
    const incomingTs = Number(ts) || 1;
    if (!localTs || incomingTs > localTs) {
      store.progress.chaptersRead[k] = incomingTs;
      changed = true;
    }
  }

  // 2. Last position (newest wins)
  const remotePosTs = Number(remote.progress?.updatedAt) || 0;
  if (remotePosTs > (store.progress.updatedAt || 0)) {
    store.progress.lastBook = remote.progress.lastBook ?? store.progress.lastBook;
    store.progress.lastChapter = remote.progress.lastChapter ?? store.progress.lastChapter;
    store.progress.lastVerse = remote.progress.lastVerse ?? store.progress.lastVerse;
    store.progress.updatedAt = remotePosTs;
    changed = true;
  }

  // 3. Bookmarks (per-ref last-write-wins with tombstones)
  for (const [ref, rec] of Object.entries(remote.bookmarks || {})) {
    if (!rec || typeof rec !== 'object') continue;
    const localRec = store.bookmarks[ref];
    if (!localRec || (rec.updatedAt || 0) > (localRec.updatedAt || 0)) {
      store.bookmarks[ref] = { ref, updatedAt: rec.updatedAt || Date.now(), ...(rec.deleted ? { deleted: true } : {}) };
      changed = true;
    }
  }

  // 4. Highlights (per-ref last-write-wins with tombstones)
  for (const [ref, rec] of Object.entries(remote.highlights || {})) {
    if (!rec || typeof rec !== 'object') continue;
    const localRec = store.highlights[ref];
    if (!localRec || (rec.updatedAt || 0) > (localRec.updatedAt || 0)) {
      store.highlights[ref] = rec.deleted
        ? { ref, color: null, updatedAt: rec.updatedAt || Date.now(), deleted: true }
        : { ref, color: VALID_COLORS.has(rec.color) ? rec.color : 'gold', updatedAt: rec.updatedAt || Date.now() };
      changed = true;
    }
  }

  const remoteSettingsTs = Number(remote.settingsUpdatedAt) || 0;
  const remoteSettingsNewer = remoteSettingsTs > (store.settingsUpdatedAt || 0);
  if (remoteSettingsNewer) {
    store.settingsUpdatedAt = remoteSettingsTs;
    changed = true;
  }

  if (changed) saveSyncStore(store);
  return { changed, remoteSettingsNewer };
}
