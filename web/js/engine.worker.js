// engine.worker.js - High-speed Web Worker engine mirroring BibleData, SearchEngine,
// CompareEngine, CrossRefs, and NumberStats from the Lazarus desktop app with 100% accuracy.

const TOKEN_SUPPLIED = 1;
const TOKEN_POSSESSIVE = 2;
const FIRST_NT_BOOK = 39;

const OSIS_BOOKS = [
  'Gen','Exod','Lev','Num','Deut','Josh','Judg','Ruth','1Sam','2Sam',
  '1Kgs','2Kgs','1Chr','2Chr','Ezra','Neh','Esth','Job','Ps','Prov',
  'Eccl','Song','Isa','Jer','Lam','Ezek','Dan','Hos','Joel','Amos',
  'Obad','Jonah','Mic','Nah','Hab','Zeph','Hag','Zech','Mal',
  'Matt','Mark','Luke','John','Acts','Rom','1Cor','2Cor','Gal','Eph',
  'Phil','Col','1Thess','2Thess','1Tim','2Tim','Titus','Phlm','Heb',
  'Jas','1Pet','2Pet','1John','2John','3John','Jude','Rev'
];

function isAsciiLetter(code) {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isQuoteChar(code) {
  return code === 0x27 || code === 0x2019 || code === 0x2018;
}

function normalizeApostrophes(s) {
  return s.replace(/[\u2018\u2019]/g, "'");
}

function normalizeBookKey(s) {
  return s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
}

// Linear-time O(m + n) wildcard matcher (* and ?) — zero RegExp, immune to ReDoS
function globMatch(pattern, str) {
  let pi = 0, si = 0, starIdx = -1, matchIdx = 0;
  const pLen = pattern.length;
  const sLen = str.length;
  while (si < sLen) {
    if (pi < pLen && (pattern[pi] === '?' || pattern[pi] === str[si])) {
      pi++;
      si++;
    } else if (pi < pLen && pattern[pi] === '*') {
      starIdx = pi++;
      matchIdx = si;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      si = ++matchIdx;
    } else {
      return false;
    }
  }
  while (pi < pLen && pattern[pi] === '*') pi++;
  return pi === pLen;
}

const MAX_QUERY_LEN = 300;
const MAX_SEARCH_TERMS = 24;

function countSubstring(sub, str) {
  if (!sub || sub.length > str.length) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = str.indexOf(sub, pos);
    if (idx < 0) break;
    count++;
    pos = idx + sub.length; // non-overlapping
  }
  return count;
}

function pct(part, whole) {
  return whole > 0 ? ((part * 100) / whole).toFixed(2) + '%' : '0.00%';
}

function fmtNum(n) {
  return Number(n).toLocaleString('en-US');
}

function formatDiv(total, divisor) {
  const q = Math.floor(total / divisor);
  const r = total % divisor;
  if (r === 0) return `${fmtNum(q)} (exact)`;
  return `${(total / divisor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (R${r})`;
}

function divisibilityNote(total, extra = '') {
  let note = '';
  if (total > 0) {
    if (total % 21 === 0) note = `Divisible by 3 & 7 (21 x ${fmtNum(total / 21)})`;
    else if (total % 7 === 0) note = `Divisible by 7 (7 x ${fmtNum(total / 7)})`;
    else if (total % 3 === 0) note = `Divisible by 3 (3 x ${fmtNum(total / 3)})`;
  }
  if (extra) note = note ? `${note}; ${extra}` : extra;
  return note;
}

class KJVEngine {
  constructor() {
    this.books = [];
    this.chapters = [];
    this.verseBook = null;
    this.verseChapter = null;
    this.verseNum = null;
    this.verseChapIdx = null;
    this.verseTexts = [];
    this.verseTokStart = null;
    this.verseTokCount = null;

    this.tokWordId = null;
    this.tokExactId = null;
    this.tokStart = null;
    this.tokLen = null;
    this.tokFlags = null;

    this.words = [];
    this.exactWords = [];
    this.wordMap = new Map();
    this.exactMap = new Map();
    this.wordTokenCount = null;
    this.wordVerseCount = null;
    this.postingsFirst = null;
    this.postingsList = null;
    this.idf = null;
    this.totalTokens = 0;

    this.isStop = new Uint8Array(0);
    this.stopSet = new Set();

    // Cross-references
    this.xrefLoaded = false;
    this.xrefCount = 0;
    this.xrefFrom = null;
    this.xrefToStart = null;
    this.xrefToEnd = null;
    this.xrefVotes = null;
    this.outFirst = null;
    this.outList = null;
    this.inFirst = null;
    this.inList = null;

    // Reusable scratch buffer for candidate deduplication
    this.stamp = null;
    this.stampVal = 0;
  }

  addWord(lower) {
    let id = this.wordMap.get(lower);
    if (id === undefined) {
      id = this.words.length;
      this.words.push(lower);
      this.wordMap.set(lower, id);
    }
    return id;
  }

  addExact(exact) {
    let id = this.exactMap.get(exact);
    if (id === undefined) {
      id = this.exactWords.length;
      this.exactWords.push(exact);
      this.exactMap.set(exact, id);
    }
    return id;
  }

  loadBibleText(rawText) {
    const t0 = performance.now();
    const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/);

    const books = [];
    const chapters = [];
    const vBook = new Uint8Array(32000);
    const vChap = new Uint16Array(32000);
    const vNum = new Uint16Array(32000);
    const vChapIdx = new Uint16Array(32000);
    const vTexts = [];
    const vTokStart = new Int32Array(32000);
    const vTokCount = new Uint16Array(32000);

    let tokCap = 820000;
    let tokW = new Uint16Array(tokCap);
    let tokE = new Uint16Array(tokCap);
    let tokS = new Uint16Array(tokCap);
    let tokL = new Uint8Array(tokCap);
    let tokF = new Uint8Array(tokCap);
    let tokLenTotal = 0;

    const growTokens = () => {
      tokCap *= 2;
      const nw = new Uint16Array(tokCap); nw.set(tokW); tokW = nw;
      const ne = new Uint16Array(tokCap); ne.set(tokE); tokE = ne;
      const ns = new Uint16Array(tokCap); ns.set(tokS); tokS = ns;
      const nl = new Uint8Array(tokCap);  nl.set(tokL); tokL = nl;
      const nf = new Uint8Array(tokCap);  nf.set(tokF); tokF = nf;
    };

    let curBook = -1;
    let curChapter = -1;
    let vCount = 0;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const refPart = line.slice(0, tab);
      const colon = refPart.lastIndexOf(':');
      if (colon <= 0) continue;
      const sp = refPart.lastIndexOf(' ', colon);
      if (sp <= 0) continue;

      const bookName = refPart.slice(0, sp);
      const cNum = parseInt(refPart.slice(sp + 1, colon), 10);
      const vn = parseInt(refPart.slice(colon + 1), 10);
      if (!cNum || !vn) continue;

      if (curBook < 0 || books[curBook].name !== bookName) {
        curBook = books.length;
        books.push({
          name: bookName,
          firstVerse: vCount,
          lastVerse: vCount,
          firstChapterIndex: chapters.length,
          chapterCount: 0,
          tokenCount: 0
        });
        curChapter = -1;
      }
      if (curChapter < 0 || chapters[curChapter].chapter !== cNum) {
        curChapter = chapters.length;
        chapters.push({
          book: curBook,
          chapter: cNum,
          firstVerse: vCount,
          lastVerse: vCount,
          tokenCount: 0
        });
        books[curBook].chapterCount++;
      }

      const text = line.slice(tab + 1);
      vBook[vCount] = curBook;
      vChap[vCount] = cNum;
      vNum[vCount] = vn;
      vChapIdx[vCount] = curChapter;
      vTexts.push(text);

      // Tokenize verse identically to BibleData.pas
      const startIdx = tokLenTotal;
      let i = 0;
      const len = text.length;
      let inBracket = false;
      while (i < len) {
        const ch = text.charCodeAt(i);
        if (ch === 91) { // '['
          inBracket = true;
          i++;
        } else if (ch === 93) { // ']'
          inBracket = false;
          i++;
        } else if (isAsciiLetter(ch)) {
          const start = i;
          while (i < len && isAsciiLetter(text.charCodeAt(i))) i++;
          while (i + 1 < len && text.charCodeAt(i) === 45 && isAsciiLetter(text.charCodeAt(i + 1))) {
            i++;
            while (i < len && isAsciiLetter(text.charCodeAt(i))) i++;
          }
          const baseEnd = i;
          const base = text.slice(start, baseEnd);
          let flags = inBracket ? TOKEN_SUPPLIED : 0;

          if (i < len && isQuoteChar(text.charCodeAt(i))) {
            if (i + 1 < len && (text.charCodeAt(i + 1) === 115 || text.charCodeAt(i + 1) === 83) &&
                (i + 2 >= len || !isAsciiLetter(text.charCodeAt(i + 2)))) {
              flags |= TOKEN_POSSESSIVE;
              i += 2;
            } else if (i + 1 >= len || !isAsciiLetter(text.charCodeAt(i + 1))) {
              flags |= TOKEN_POSSESSIVE;
              i += 1;
            }
          }

          if (tokLenTotal >= tokCap) growTokens();
          const wid = this.addWord(base.toLowerCase());
          const eid = this.addExact(base);
          tokW[tokLenTotal] = wid;
          tokE[tokLenTotal] = eid;
          tokS[tokLenTotal] = start;
          tokL[tokLenTotal] = i - start;
          tokF[tokLenTotal] = flags;
          tokLenTotal++;
        } else {
          i++;
        }
      }

      const count = tokLenTotal - startIdx;
      vTokStart[vCount] = startIdx;
      vTokCount[vCount] = count;
      books[curBook].lastVerse = vCount;
      books[curBook].tokenCount += count;
      chapters[curChapter].lastVerse = vCount;
      chapters[curChapter].tokenCount += count;
      vCount++;
    }

    this.books = books;
    this.chapters = chapters;
    this.verseBook = vBook.subarray(0, vCount);
    this.verseChapter = vChap.subarray(0, vCount);
    this.verseNum = vNum.subarray(0, vCount);
    this.verseChapIdx = vChapIdx.subarray(0, vCount);
    this.verseTexts = vTexts;
    this.verseTokStart = vTokStart.subarray(0, vCount);
    this.verseTokCount = vTokCount.subarray(0, vCount);

    this.tokWordId = tokW.subarray(0, tokLenTotal);
    this.tokExactId = tokE.subarray(0, tokLenTotal);
    this.tokStart = tokS.subarray(0, tokLenTotal);
    this.tokLen = tokL.subarray(0, tokLenTotal);
    this.tokFlags = tokF.subarray(0, tokLenTotal);
    this.totalTokens = tokLenTotal;

    // Build word counts, inverted postings, and IDF weights
    const W = this.words.length;
    const wt = new Int32Array(W);
    const wv = new Int32Array(W);
    const lastSeen = new Int32Array(W).fill(-1);

    for (let v = 0; v < vCount; v++) {
      const s = this.verseTokStart[v];
      const e = s + this.verseTokCount[v];
      for (let t = s; t < e; t++) {
        const wid = this.tokWordId[t];
        wt[wid]++;
        if (lastSeen[wid] !== v) {
          lastSeen[wid] = v;
          wv[wid]++;
        }
      }
    }
    this.wordTokenCount = wt;
    this.wordVerseCount = wv;

    const pFirst = new Int32Array(W + 1);
    for (let w = 0; w < W; w++) pFirst[w + 1] = pFirst[w] + wv[w];
    const pList = new Int32Array(pFirst[W]);
    const fill = new Int32Array(W);
    for (let w = 0; w < W; w++) fill[w] = pFirst[w];
    lastSeen.fill(-1);

    for (let v = 0; v < vCount; v++) {
      const s = this.verseTokStart[v];
      const e = s + this.verseTokCount[v];
      for (let t = s; t < e; t++) {
        const wid = this.tokWordId[t];
        if (lastSeen[wid] !== v) {
          lastSeen[wid] = v;
          pList[fill[wid]++] = v;
        }
      }
    }
    this.postingsFirst = pFirst;
    this.postingsList = pList;

    const idf = new Float64Array(W);
    for (let w = 0; w < W; w++) {
      idf[w] = wv[w] > 0 ? Math.log(vCount / wv[w]) : 0;
    }
    this.idf = idf;
    this.stamp = new Int32Array(vCount);
    this.stampVal = 0;

    return {
      verseCount: vCount,
      bookCount: books.length,
      chapterCount: chapters.length,
      totalTokens: this.totalTokens,
      wordCount: W,
      loadMs: Math.round(performance.now() - t0)
    };
  }

  loadXRefsBinary(arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    if (arrayBuffer.byteLength < 8) return { loaded: false, count: 0 };
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'KXRF') return { loaded: false, count: 0 };
    const count = dv.getUint32(4, true);
    const nv = this.verseTexts.length;

    const fromArr = new Uint16Array(count);
    const toS = new Uint16Array(count);
    const toE = new Uint16Array(count);
    const votes = new Int16Array(count);

    const outFirst = new Int32Array(nv + 1);
    const inFirst = new Int32Array(nv + 1);
    let inTotal = 0;

    let off = 8;
    for (let i = 0; i < count; i++) {
      const f = dv.getUint16(off, true);
      const a = dv.getUint16(off + 2, true);
      const z = dv.getUint16(off + 4, true);
      const v = dv.getInt16(off + 6, true);
      off += 8;
      fromArr[i] = f;
      toS[i] = a;
      toE[i] = z;
      votes[i] = v;
      outFirst[f + 1]++;
      for (let k = a; k <= z; k++) {
        inFirst[k + 1]++;
        inTotal++;
      }
    }

    for (let i = 1; i <= nv; i++) {
      outFirst[i] += outFirst[i - 1];
      inFirst[i] += inFirst[i - 1];
    }

    const outList = new Int32Array(count);
    const fill = new Int32Array(nv);
    for (let i = 0; i < nv; i++) fill[i] = outFirst[i];
    for (let i = 0; i < count; i++) outList[fill[fromArr[i]]++] = i;

    const inList = new Int32Array(inTotal);
    for (let i = 0; i < nv; i++) fill[i] = inFirst[i];
    for (let i = 0; i < count; i++) {
      for (let k = toS[i]; k <= toE[i]; k++) inList[fill[k]++] = i;
    }

    this.xrefFrom = fromArr;
    this.xrefToStart = toS;
    this.xrefToEnd = toE;
    this.xrefVotes = votes;
    this.outFirst = outFirst;
    this.outList = outList;
    this.inFirst = inFirst;
    this.inList = inList;
    this.xrefCount = count;
    this.xrefLoaded = true;
    return { loaded: true, count };
  }

  setStopWords(list) {
    this.stopSet = new Set();
    this.isStop = new Uint8Array(this.words.length);
    for (const raw of list || []) {
      const w = raw.trim().toLowerCase();
      if (!w) continue;
      this.stopSet.add(w);
      const id = this.wordMap.get(w);
      if (id !== undefined) this.isStop[id] = 1;
    }
  }

  verseRef(v) {
    if (v < 0 || v >= this.verseTexts.length) return '';
    return `${this.books[this.verseBook[v]].name} ${this.verseChapter[v]}:${this.verseNum[v]}`;
  }

  chapterRef(ci) {
    if (ci < 0 || ci >= this.chapters.length) return '';
    const c = this.chapters[ci];
    return `${this.books[c.book].name} ${c.chapter}`;
  }

  rangeRef(a, z) {
    let r = this.verseRef(a);
    if (z > a) {
      if (this.verseChapIdx[z] === this.verseChapIdx[a]) r += '-' + this.verseNum[z];
      else r += ' - ' + this.verseRef(z);
    }
    return r;
  }

  findBook(name) {
    let key = normalizeBookKey(name);
    if (!key) return -1;
    if (key === 'psalms' || key === 'pss') key = 'psalm';
    if (key === 'songofsongs' || key === 'canticles' || key === 'sos') key = 'songofsolomon';
    if (key === 'revelations') key = 'revelation';
    for (let i = 0; i < this.books.length; i++) {
      if (normalizeBookKey(this.books[i].name) === key || OSIS_BOOKS[i].toLowerCase() === key) return i;
    }
    for (let i = 0; i < this.books.length; i++) {
      if (normalizeBookKey(this.books[i].name).startsWith(key)) return i;
    }
    return -1;
  }

  findVerse(bookIdx, chap, ver) {
    if (bookIdx < 0 || bookIdx >= this.books.length) return -1;
    const b = this.books[bookIdx];
    if (chap < 1 || chap > b.chapterCount) return -1;
    const ci = b.firstChapterIndex + chap - 1;
    if (ver < 1) return -1;
    const idx = this.chapters[ci].firstVerse + ver - 1;
    if (idx > this.chapters[ci].lastVerse || this.verseNum[idx] !== ver) return -1;
    return idx;
  }

  parseReferenceParts(str) {
    const t = (str || '').trim();
    if (!t) return null;
    let i = t.length - 1;
    while (i >= 0 && /[0-9:. ]/.test(t[i])) i--;
    if (i < 0) return null;
    const bookPart = t.slice(0, i + 1).trim();
    const numPart = t.slice(i + 1).trim();
    const b = this.findBook(bookPart);
    if (b < 0) return null;
    if (!numPart) return { book: b, chapter: 1, verse: 1, hasVerse: false, hasChapter: false };
    const nums = numPart.split(/[:.\s]+/).filter(Boolean);
    if (nums.length === 0 || nums.length > 2 || nums.some(n => !/^\d+$/.test(n))) return null;
    const c = parseInt(nums[0], 10);
    const hasVerse = nums.length === 2;
    const v = hasVerse ? parseInt(nums[1], 10) : 1;
    return { book: b, chapter: c, verse: v, hasVerse, hasChapter: true };
  }

  parseReference(str) {
    const p = this.parseReferenceParts(str);
    if (!p) return -1;
    return this.findVerse(p.book, p.chapter, p.verse);
  }

  nextStamp() {
    this.stampVal++;
    if (this.stampVal >= 0x7FFFFFF0) {
      this.stamp.fill(0);
      this.stampVal = 1;
    }
    return this.stampVal;
  }

  // ---- Search ----
  buildPattern(word, opt) {
    let w = word;
    let possessive = false;
    if (w.length > 2 && w[w.length - 2] === "'" && (w[w.length - 1] === 's' || w[w.length - 1] === 'S')) {
      possessive = true;
      w = w.slice(0, -2);
    } else if (w.length > 1 && w[w.length - 1] === "'") {
      possessive = true;
      w = w.slice(0, -1);
    }
    w = w.replace(/'/g, '');
    const N = opt.caseSensitive ? this.exactWords.length : this.words.length;
    const weights = new Uint8Array(N);
    if (!w) return { text: '', possessive, weights };

    const cmp = opt.caseSensitive ? w : w.toLowerCase();
    const isGlob = cmp.includes('*') || cmp.includes('?');
    if (isGlob || !opt.wholeWords) {
      const list = opt.caseSensitive ? this.exactWords : this.words;
      for (let i = 0; i < N; i++) {
        if (isGlob) {
          if (globMatch(opt.wholeWords ? cmp : `*${cmp}*`, list[i])) weights[i] = 1;
        } else {
          weights[i] = countSubstring(cmp, list[i]);
        }
      }
    } else {
      const id = opt.caseSensitive ? this.exactMap.get(cmp) : this.wordMap.get(cmp);
      if (id !== undefined) weights[id] = 1;
    }
    return { text: w, possessive, weights };
  }

  tokenWeight(pat, tokIdx, opt) {
    const flags = this.tokFlags[tokIdx];
    if (pat.possessive) {
      if ((flags & TOKEN_POSSESSIVE) === 0) return 0;
    } else if (!opt.includePossessives && (flags & TOKEN_POSSESSIVE) !== 0) {
      return 0;
    }
    return pat.weights[opt.caseSensitive ? this.tokExactId[tokIdx] : this.tokWordId[tokIdx]];
  }

  parseQuery(query, opt) {
    const q = normalizeApostrophes(String(query || '').slice(0, MAX_QUERY_LEN));
    const groups = [];
    let curGroup = [];
    let cur = '';
    let inQuote = false;

    const flushWord = () => {
      let w = cur.replace(/^[-']+/, '').replace(/-+$/, '');
      cur = '';
      if (!w) return;
      if (inQuote || opt.mode === 'phrase') curGroup.push(w);
      else groups.push([w]);
    };
    const flushGroup = () => {
      if (curGroup.length > 0) {
        groups.push(curGroup);
        curGroup = [];
      }
    };

    for (let i = 0; i < q.length; i++) {
      const ch = q[i];
      if (ch === '"') {
        flushWord();
        if (inQuote) flushGroup();
        inQuote = !inQuote;
      } else if (/[A-Za-z\-'*?]/.test(ch)) {
        cur += ch;
      } else {
        flushWord();
      }
    }
    flushWord();
    flushGroup();

    const terms = [];
    const ignored = [];
    const seenDisp = new Set();

    for (const grp of groups) {
      if (grp.length === 1) {
        const base = grp[0].replace(/'/g, '').toLowerCase();
        if (!opt.includeStopWords && opt.mode !== 'phrase' && this.stopSet.has(base)) {
          if (!ignored.includes(grp[0].toLowerCase())) ignored.push(grp[0].toLowerCase());
          continue;
        }
      }
      const disp = grp.join(' ');
      const key = opt.caseSensitive ? disp : disp.toLowerCase();
      if (seenDisp.has(key)) continue;
      if (terms.length >= MAX_SEARCH_TERMS) break;
      seenDisp.add(key);
      terms.push({
        display: disp,
        patterns: grp.map(w => this.buildPattern(w, opt))
      });
    }

    const ignoredStopWords = ignored.join(', ');
    if (terms.length === 0) {
      const message = ignoredStopWords
        ? `Only stop words were typed (${ignoredStopWords}). Turn on Search > Include Stop Words to search for them.`
        : 'Type a word or phrase to search.';
      return { terms: [], ignoredStopWords, message };
    }
    return { terms, ignoredStopWords, message: '' };
  }

  executeReferenceSearch(query, opt, t0) {
    const q = (query || '').trim();
    if (!q || !/\d/.test(q)) return null;

    const NB = this.books.length;
    const NC = this.chapters.length;
    const NV = this.verseTexts.length;
    const scope = opt.scope || 'bible';
    const inScope = (v) => {
      const b = this.verseBook[v];
      if (scope === 'ot') return b < FIRST_NT_BOOK;
      if (scope === 'nt') return b >= FIRST_NT_BOOK;
      if (scope === 'book') return b === (opt.scopeBook || 0);
      if (scope === 'chapter') return this.verseChapIdx[v] === (opt.scopeChapterIndex || 0);
      return true;
    };

    const matchedVerses = [];
    let refLabel = '';

    // Case 1: Bare chapter:verse (e.g. "3:16" -> all 3:16 verses in scope)
    const bareCv = /^(\d{1,3})\s*:\s*(\d{1,3})$/.exec(q);
    if (bareCv) {
      const chap = parseInt(bareCv[1], 10);
      const ver = parseInt(bareCv[2], 10);
      refLabel = `Chapter ${chap}, Verse ${ver} (${chap}:${ver})`;
      for (let v = 0; v < NV; v++) {
        if (!inScope(v)) continue;
        if (this.verseChapter[v] === chap && this.verseNum[v] === ver) {
          matchedVerses.push(v);
        }
      }
    } else {
      // Case 2: Book + chapter[:verse] (e.g. "John 3:16", "john 3 16", "Ps 23")
      const parts = this.parseReferenceParts(q);
      if (!parts || !parts.hasChapter) return null;
      const vIdx = this.findVerse(parts.book, parts.chapter, parts.verse);
      if (vIdx < 0) {
        const bk = this.books[parts.book];
        return {
          query,
          options: opt,
          message: `"${q}" is not a verse in the King James Bible (${bk.name} has ${bk.chapterCount} chapter${bk.chapterCount === 1 ? '' : 's'}).`,
          ignoredStopWords: '',
          matchCount: 0,
          totalOccurrences: 0,
          elapsedMs: Math.round(performance.now() - t0)
        };
      }
      if (parts.hasVerse) {
        refLabel = this.verseRef(vIdx);
        matchedVerses.push(vIdx);
      } else {
        const ci = this.verseChapIdx[vIdx];
        refLabel = this.chapterRef(ci);
        for (let v = this.chapters[ci].firstVerse; v <= this.chapters[ci].lastVerse; v++) {
          matchedVerses.push(v);
        }
      }
    }

    const bookVerses = new Int32Array(NB);
    const bookOcc = new Int32Array(NB);
    const chapterVerses = new Int32Array(NC);
    const chapterOcc = new Int32Array(NC);
    let scopeTokens = 0;
    for (let v = 0; v < NV; v++) {
      if (inScope(v)) scopeTokens += this.verseTokCount[v];
    }
    for (const v of matchedVerses) {
      const b = this.verseBook[v];
      const ci = this.verseChapIdx[v];
      bookVerses[b]++;
      bookOcc[b]++;
      chapterVerses[ci]++;
      chapterOcc[ci]++;
    }

    const totalOccurrences = matchedVerses.length;
    const bookRows = [];
    for (let b = 0; b < NB; b++) {
      if (bookOcc[b] === 0) continue;
      bookRows.push({
        book: b,
        name: this.books[b].name === 'Psalm' ? 'Psalms' : this.books[b].name,
        verses: bookVerses[b],
        occ: bookOcc[b],
        pct: pct(bookOcc[b], totalOccurrences),
        per1000: ((bookOcc[b] * 1000) / Math.max(1, this.books[b].tokenCount)).toFixed(2),
        isTotal: false
      });
    }
    bookRows.push({
      book: 100000,
      name: 'TOTAL',
      verses: matchedVerses.length,
      occ: totalOccurrences,
      pct: pct(totalOccurrences, totalOccurrences),
      per1000: ((totalOccurrences * 1000) / Math.max(1, scopeTokens)).toFixed(2),
      isTotal: true
    });

    const chapterRows = [];
    for (let ci = 0; ci < NC; ci++) {
      if (chapterOcc[ci] === 0) continue;
      chapterRows.push({
        chapterIndex: ci,
        firstVerse: this.chapters[ci].firstVerse,
        name: this.chapterRef(ci),
        verses: chapterVerses[ci],
        occ: chapterOcc[ci],
        pct: pct(chapterOcc[ci], totalOccurrences),
        per1000: ((chapterOcc[ci] * 1000) / Math.max(1, this.chapters[ci].tokenCount)).toFixed(2)
      });
    }

    const maxDisplay = opt.maxDisplay || 300;
    const displayVerses = matchedVerses.slice(0, maxDisplay).map(v => ({
      verse: v,
      ref: this.verseRef(v),
      occ: 1,
      text: this.verseTexts[v]
    }));

    const elapsedMs = Math.round(performance.now() - t0);
    const scopeNames = {
      bible: 'Whole Bible',
      ot: 'Old Testament',
      nt: 'New Testament',
      book: this.books[opt.scopeBook || 0]?.name || 'Current Book',
      chapter: this.chapterRef(opt.scopeChapterIndex || 0)
    };
    const summaryText = [
      `REFERENCE LOOKUP: ${refLabel}`,
      `Scope: ${scopeNames[scope] || 'Whole Bible'}`,
      `Matching verses: ${fmtNum(matchedVerses.length)} (${elapsedMs} ms)`
    ].join('\n');

    return {
      query,
      options: opt,
      isReferenceSearch: true,
      refLabel,
      message: matchedVerses.length === 0 ? `No verses match reference "${q}" in ${scopeNames[scope] || 'Whole Bible'}.` : '',
      ignoredStopWords: '',
      matchCount: matchedVerses.length,
      totalOccurrences,
      firstMatchVerse: matchedVerses.length > 0 ? matchedVerses[0] : -1,
      firstMatchOcc: matchedVerses.length > 0 ? 1 : 0,
      elapsedMs,
      highlightWords: [],
      summaryText,
      bookRows,
      chapterRows,
      displayVerses,
      bookOccMap: Array.from(bookOcc),
      bookVersesMap: Array.from(bookVerses),
      chapterOccMap: Array.from(chapterOcc),
      chapterVersesMap: Array.from(chapterVerses),
      termsSummary: []
    };
  }

  executeSearch(query, opt) {
    const t0 = performance.now();
    const refRes = this.executeReferenceSearch(query, opt, t0);
    if (refRes) return refRes;
    const parsed = this.parseQuery(query, opt);
    if (parsed.message) {
      return {
        query,
        options: opt,
        message: parsed.message,
        ignoredStopWords: parsed.ignoredStopWords,
        matchCount: 0,
        totalOccurrences: 0,
        elapsedMs: Math.round(performance.now() - t0)
      };
    }

    const terms = parsed.terms;
    const NT = terms.length;
    const NB = this.books.length;
    const NC = this.chapters.length;
    const NV = this.verseTexts.length;

    const termStats = terms.map(tm => ({
      display: tm.display,
      patterns: tm.patterns,
      occurrences: 0,
      occInMatches: 0,
      verseCount: 0,
      chapterCount: 0,
      bookCount: 0,
      otOccurrences: 0,
      ntOccurrences: 0,
      firstVerse: -1,
      lastVerse: -1,
      maxInVerse: 0,
      maxVerse: -1,
      lastChap: -1,
      lastBook: -1,
      formCounts: tm.patterns.length === 1 ? new Int32Array(this.exactWords.length) : null
    }));

    const bookVerses = new Int32Array(NB);
    const bookOcc = new Int32Array(NB);
    const chapterVerses = new Int32Array(NC);
    const chapterOcc = new Int32Array(NC);
    const matchedVerses = [];
    const matchedOcc = [];

    let scopeVerses = 0;
    let scopeTokens = 0;
    let scopeChapters = 0;
    let scopeBooks = 0;
    let lastScopeChap = -1;
    let lastScopeBook = -1;
    let totalOccurrences = 0;
    const termOcc = new Int32Array(NT);

    for (let v = 0; v < NV; v++) {
      const b = this.verseBook[v];
      const ci = this.verseChapIdx[v];
      if (opt.scope === 'ot' && b >= FIRST_NT_BOOK) continue;
      if (opt.scope === 'nt' && b < FIRST_NT_BOOK) continue;
      if (opt.scope === 'book' && b !== opt.scopeBook) continue;
      if (opt.scope === 'chapter' && ci !== opt.scopeChapterIndex) continue;

      scopeVerses++;
      if (ci !== lastScopeChap) { scopeChapters++; lastScopeChap = ci; }
      if (b !== lastScopeBook) { scopeBooks++; lastScopeBook = b; }

      const s = this.verseTokStart[v];
      const cnt = this.verseTokCount[v];
      const e = s + cnt;
      if (opt.includeSupplied) {
        scopeTokens += cnt;
      } else {
        for (let k = s; k < e; k++) if ((this.tokFlags[k] & TOKEN_SUPPLIED) === 0) scopeTokens++;
      }

      let vTotal = 0;
      for (let ti = 0; ti < NT; ti++) {
        const tm = termStats[ti];
        const PL = tm.patterns.length;
        let occ = 0;
        if (PL === 1) {
          const pat = tm.patterns[0];
          for (let k = s; k < e; k++) {
            if (!opt.includeSupplied && (this.tokFlags[k] & TOKEN_SUPPLIED) !== 0) continue;
            const w = this.tokenWeight(pat, k, opt);
            if (w > 0) {
              occ += w;
              if (tm.formCounts) tm.formCounts[this.tokExactId[k]] += w;
            }
          }
        } else {
          // Phrase scan (non-overlapping)
          const inc = [];
          for (let k = s; k < e; k++) {
            if (opt.includeSupplied || (this.tokFlags[k] & TOKEN_SUPPLIED) === 0) inc.push(k);
          }
          let idx = 0;
          while (idx <= inc.length - PL) {
            let ok = true;
            for (let p = 0; p < PL; p++) {
              if (this.tokenWeight(tm.patterns[p], inc[idx + p], opt) === 0) { ok = false; break; }
            }
            if (ok) { occ++; idx += PL; } else idx++;
          }
        }

        termOcc[ti] = occ;
        if (occ > 0) {
          tm.occurrences += occ;
          tm.verseCount++;
          if (ci !== tm.lastChap) { tm.chapterCount++; tm.lastChap = ci; }
          if (b !== tm.lastBook) { tm.bookCount++; tm.lastBook = b; }
          if (b >= FIRST_NT_BOOK) tm.ntOccurrences += occ; else tm.otOccurrences += occ;
          if (tm.firstVerse < 0) tm.firstVerse = v;
          tm.lastVerse = v;
          if (occ > tm.maxInVerse) { tm.maxInVerse = occ; tm.maxVerse = v; }
          vTotal += occ;
        }
      }

      let matches = false;
      if (opt.mode === 'all') {
        matches = true;
        for (let ti = 0; ti < NT; ti++) if (termOcc[ti] === 0) { matches = false; break; }
      } else {
        matches = vTotal > 0;
      }

      if (matches) {
        matchedVerses.push(v);
        matchedOcc.push(vTotal);
        totalOccurrences += vTotal;
        bookVerses[b]++;
        bookOcc[b] += vTotal;
        chapterVerses[ci]++;
        chapterOcc[ci] += vTotal;
        for (let ti = 0; ti < NT; ti++) termStats[ti].occInMatches += termOcc[ti];
      }
    }

    const elapsedMs = Math.round(performance.now() - t0);

    // Build bookRows & chapterRows
    const bookRows = [];
    for (let b = 0; b < NB; b++) {
      if (bookOcc[b] === 0) continue;
      bookRows.push({
        book: b,
        name: this.books[b].name === 'Psalm' ? 'Psalms' : this.books[b].name,
        verses: bookVerses[b],
        occ: bookOcc[b],
        pct: pct(bookOcc[b], totalOccurrences),
        per1000: ((bookOcc[b] * 1000) / Math.max(1, this.books[b].tokenCount)).toFixed(2),
        isTotal: false
      });
    }
    bookRows.push({
      book: 100000,
      name: 'TOTAL',
      verses: matchedVerses.length,
      occ: totalOccurrences,
      pct: pct(totalOccurrences, totalOccurrences),
      per1000: ((totalOccurrences * 1000) / Math.max(1, scopeTokens)).toFixed(2),
      isTotal: true
    });

    const chapterRows = [];
    for (let ci = 0; ci < NC; ci++) {
      if (chapterOcc[ci] === 0) continue;
      chapterRows.push({
        chapterIndex: ci,
        firstVerse: this.chapters[ci].firstVerse,
        name: this.chapterRef(ci),
        verses: chapterVerses[ci],
        occ: chapterOcc[ci],
        pct: pct(chapterOcc[ci], totalOccurrences),
        per1000: ((chapterOcc[ci] * 1000) / Math.max(1, this.chapters[ci].tokenCount)).toFixed(2)
      });
    }

    // Build detailed text summary
    const modeNames = { all: 'All words', any: 'Any word', phrase: 'Exact phrase' };
    const scopeNames = {
      bible: 'Whole Bible',
      ot: 'Old Testament',
      nt: 'New Testament',
      book: `Current book (${this.books[opt.scopeBook || 0]?.name || ''})`,
      chapter: `Current chapter (${this.chapterRef(opt.scopeChapterIndex || 0)})`
    };
    const lines = [];
    lines.push('SEARCH SUMMARY');
    lines.push('==============');
    lines.push(`Query        : ${query}`);
    lines.push(`Mode         : ${modeNames[opt.mode] || opt.mode}`);
    lines.push(`Scope        : ${scopeNames[opt.scope] || opt.scope}`);
    lines.push(`Options      : ${opt.caseSensitive ? 'case sensitive' : 'ignore case'}, ${opt.wholeWords ? 'whole words' : 'substrings'}, ${opt.includePossessives ? 'possessives counted' : 'possessives not counted'}, ${opt.includeSupplied ? 'supplied [italic] words counted' : 'supplied [italic] words skipped'}, ${opt.includeStopWords ? 'stop words included' : 'stop words ignored'}`);
    if (parsed.ignoredStopWords) lines.push(`Ignored stop words: ${parsed.ignoredStopWords}`);
    lines.push(`Time         : ${elapsedMs} ms`);
    lines.push('');
    lines.push('SCOPE');
    lines.push(`  Books ${scopeBooks}, chapters ${scopeChapters}, verses ${fmtNum(scopeVerses)}, words ${fmtNum(scopeTokens)}`);
    lines.push('');
    lines.push('MATCHING VERSES');
    lines.push(`  Verses matched        : ${fmtNum(matchedVerses.length)} (${pct(matchedVerses.length, scopeVerses)} of verses in scope)`);
    lines.push(`  Chapters with matches : ${fmtNum(chapterRows.length)}`);
    lines.push(`  Books with matches    : ${fmtNum(bookRows.length - 1)}`);
    lines.push(`  Occurrences in matches: ${fmtNum(totalOccurrences)}`);
    if (matchedVerses.length > 0) {
      lines.push(`  First match           : ${this.verseRef(matchedVerses[0])}`);
      lines.push(`  Last match            : ${this.verseRef(matchedVerses[matchedVerses.length - 1])}`);
      let bestV = 0;
      for (let i = 1; i < matchedOcc.length; i++) if (matchedOcc[i] > matchedOcc[bestV]) bestV = i;
      lines.push(`  Most in one verse     : ${matchedOcc[bestV]} (${this.verseRef(matchedVerses[bestV])})`);
      let bestC = chapterRows[0];
      for (const c of chapterRows) if (c.occ > bestC.occ) bestC = c;
      if (bestC) lines.push(`  Most in one chapter   : ${bestC.occ} (${bestC.name})`);
      let bestB = null;
      for (const b of bookRows) if (!b.isTotal && (!bestB || b.occ > bestB.occ)) bestB = b;
      if (bestB) lines.push(`  Most in one book      : ${bestB.occ} (${bestB.name})`);
      lines.push(`  Average per matching verse  : ${(totalOccurrences / matchedVerses.length).toFixed(2)}`);
      if (chapterRows.length > 0) {
        lines.push(`  Average per matching chapter: ${(totalOccurrences / chapterRows.length).toFixed(2)}`);
      }
    }

    const highlightWords = [];
    for (let ti = 0; ti < NT; ti++) {
      const tm = termStats[ti];
      const termText = tm.patterns.map(p => p.text).filter(Boolean).join(' ');
      if (termText) highlightWords.push(termText);
      lines.push('');
      lines.push(`TERM ${ti + 1}: "${tm.display}"`);
      lines.push(`  Total occurrences in scope : ${fmtNum(tm.occurrences)}`);
      lines.push(`  Occurrences in matching verses: ${fmtNum(tm.occInMatches)}`);
      lines.push(`  Verses containing it       : ${fmtNum(tm.verseCount)}`);
      lines.push(`  Chapters containing it     : ${fmtNum(tm.chapterCount)} of ${fmtNum(scopeChapters)}`);
      lines.push(`  Books containing it        : ${fmtNum(tm.bookCount)} of ${fmtNum(scopeBooks)}`);
      lines.push(`  Old Testament occurrences  : ${fmtNum(tm.otOccurrences)}`);
      lines.push(`  New Testament occurrences  : ${fmtNum(tm.ntOccurrences)}`);
      if (tm.occurrences > 0) {
        lines.push(`  Frequency                  : ${pct(tm.occurrences, scopeTokens)} of all words in scope (1 in ${(scopeTokens / tm.occurrences).toFixed(1)} words)`);
        lines.push(`  First occurrence           : ${this.verseRef(tm.firstVerse)}`);
        lines.push(`  Last occurrence            : ${this.verseRef(tm.lastVerse)}`);
        lines.push(`  Most in one verse          : ${tm.maxInVerse} (${this.verseRef(tm.maxVerse)})`);
      }
      if (tm.formCounts) {
        const forms = [];
        for (let i = 0; i < tm.formCounts.length; i++) {
          if (tm.formCounts[i] > 0) forms.push([this.exactWords[i], tm.formCounts[i]]);
        }
        forms.sort((a, b) => b[1] - a[1]);
        if (forms.length > 0) {
          lines.push(`  Word forms found (${forms.length}):`);
          for (const [f, c] of forms.slice(0, 40)) {
            lines.push(`    ${f.padEnd(20)} ${fmtNum(c)}`);
          }
          if (forms.length > 40) lines.push(`    ... and ${forms.length - 40} more forms`);
        }
      }
    }

    const maxDisplay = opt.maxDisplay || 300;
    const displayVerses = matchedVerses.slice(0, maxDisplay).map((v, idx) => ({
      verse: v,
      ref: this.verseRef(v),
      occ: matchedOcc[idx],
      text: this.verseTexts[v]
    }));

    return {
      query,
      options: opt,
      message: '',
      ignoredStopWords: parsed.ignoredStopWords,
      matchCount: matchedVerses.length,
      totalOccurrences,
      firstMatchVerse: matchedVerses.length > 0 ? matchedVerses[0] : -1,
      firstMatchOcc: matchedOcc.length > 0 ? matchedOcc[0] : 0,
      elapsedMs,
      highlightWords,
      summaryText: lines.join('\n'),
      bookRows,
      chapterRows,
      displayVerses,
      bookOccMap: Array.from(bookOcc),
      bookVersesMap: Array.from(bookVerses),
      chapterOccMap: Array.from(chapterOcc),
      chapterVersesMap: Array.from(chapterVerses),
      termsSummary: termStats.map(t => ({ display: t.display, occurrences: t.occurrences, verseCount: t.verseCount }))
    };
  }

  // ---- Compare: Similar Verses (IDF) ----
  findSimilar(vIdx, opt) {
    const s = this.verseTokStart[vIdx];
    const e = s + this.verseTokCount[vIdx];
    const seen = new Set();
    const qIds = [];
    let qWeight = 0;
    for (let k = s; k < e; k++) {
      if (!opt.includeSupplied && (this.tokFlags[k] & TOKEN_SUPPLIED) !== 0) continue;
      const wid = this.tokWordId[k];
      if (!opt.includeStopWords && this.isStop[wid]) continue;
      if (seen.has(wid)) continue;
      seen.add(wid);
      qIds.push(wid);
      qWeight += this.idf[wid];
    }
    if (qIds.length === 0 || qWeight <= 0) return [];

    const st = this.nextStamp();
    const cands = [];
    for (const wid of qIds) {
      const p0 = this.postingsFirst[wid];
      const p1 = this.postingsFirst[wid + 1];
      for (let p = p0; p < p1; p++) {
        const v = this.postingsList[p];
        if (v === vIdx || this.stamp[v] === st) continue;
        this.stamp[v] = st;
        cands.push(v);
      }
    }

    const selfNT = this.verseBook[vIdx] >= FIRST_NT_BOOK;
    const minShared = Math.max(1, opt.minSharedWords || 4);
    const present = new Uint8Array(this.words.length);
    const out = [];

    for (let ci = 0; ci < cands.length; ci++) {
      const v = cands[ci];
      if (opt.otherTestamentOnly && (this.verseBook[v] >= FIRST_NT_BOOK) === selfNT) continue;
      const vs = this.verseTokStart[v];
      const ve = vs + this.verseTokCount[v];
      for (let k = vs; k < ve; k++) {
        if (opt.includeSupplied || (this.tokFlags[k] & TOKEN_SUPPLIED) === 0) {
          present[this.tokWordId[k]] = 1;
        }
      }
      let shared = 0;
      let score = 0;
      const sharedWords = [];
      for (let j = 0; j < qIds.length; j++) {
        const wid = qIds[j];
        if (present[wid]) {
          shared++;
          score += this.idf[wid];
          sharedWords.push(this.words[wid]);
        }
      }
      for (let k = vs; k < ve; k++) present[this.tokWordId[k]] = 0;
      if (shared >= minShared) {
        out.push({
          verse: v,
          ref: this.verseRef(v),
          text: this.verseTexts[v],
          score: (score / qWeight) * 100,
          sharedCount: shared,
          sharedWords: sharedWords.join(', ')
        });
      }
    }

    out.sort((a, b) => (b.score - a.score) || (b.sharedCount - a.sharedCount) || (a.verse - b.verse));
    return opt.maxResults > 0 ? out.slice(0, opt.maxResults) : out;
  }

  // ---- Compare: Shared Phrases ----
  findSharedPhrases(vIdx, opt) {
    const s = this.verseTokStart[vIdx];
    const e = s + this.verseTokCount[vIdx];
    const srcToks = [];
    for (let k = s; k < e; k++) {
      if (opt.includeSupplied || (this.tokFlags[k] & TOKEN_SUPPLIED) === 0) srcToks.push(k);
    }
    const minPhrase = Math.max(2, opt.minPhraseWords || 4);
    if (srcToks.length < minPhrase) return [];
    const srcIds = srcToks.map(k => this.tokWordId[k]);

    const st = this.nextStamp();
    const cands = [];
    for (const wid of srcIds) {
      if (this.isStop[wid]) continue;
      const p0 = this.postingsFirst[wid];
      const p1 = this.postingsFirst[wid + 1];
      for (let p = p0; p < p1; p++) {
        const v = this.postingsList[p];
        if (v === vIdx || this.stamp[v] === st) continue;
        this.stamp[v] = st;
        cands.push(v);
      }
    }

    const selfNT = this.verseBook[vIdx] >= FIRST_NT_BOOK;
    const NS = srcIds.length;
    let prev = new Int16Array(NS + 1);
    let cur = new Int16Array(NS + 1);
    const out = [];

    for (let ci = 0; ci < cands.length; ci++) {
      const v = cands[ci];
      if (opt.otherTestamentOnly && (this.verseBook[v] >= FIRST_NT_BOOK) === selfNT) continue;
      const vs = this.verseTokStart[v];
      const ve = vs + this.verseTokCount[v];
      const dstToks = [];
      for (let k = vs; k < ve; k++) {
        if (opt.includeSupplied || (this.tokFlags[k] & TOKEN_SUPPLIED) === 0) dstToks.push(k);
      }
      if (dstToks.length < minPhrase) continue;

      prev.fill(0);
      let best = 0, bestI = 0, bestJ = 0;
      for (let j = 1; j <= dstToks.length; j++) {
        const dw = this.tokWordId[dstToks[j - 1]];
        cur[0] = 0;
        for (let i = 1; i <= NS; i++) {
          if (srcIds[i - 1] === dw) {
            const val = prev[i - 1] + 1;
            cur[i] = val;
            if (val > best) { best = val; bestI = i; bestJ = j; }
          } else {
            cur[i] = 0;
          }
        }
        const tmp = prev; prev = cur; cur = tmp;
      }
      if (best < minPhrase) continue;

      let content = 0;
      for (let i = bestI - best; i < bestI; i++) if (!this.isStop[srcIds[i]]) content++;
      if (content < 2) continue;

      const firstT = dstToks[bestJ - best];
      const lastT = dstToks[bestJ - 1];
      const pStart = this.tokStart[firstT];
      const pEnd = this.tokStart[lastT] + this.tokLen[lastT];
      out.push({
        verse: v,
        ref: this.verseRef(v),
        text: this.verseTexts[v],
        wordCount: best,
        contentWords: content,
        phrase: this.verseTexts[v].slice(pStart, pEnd)
      });
    }

    out.sort((a, b) => (b.wordCount - a.wordCount) || (b.contentWords - a.contentWords) || (a.verse - b.verse));
    return opt.maxResults > 0 ? out.slice(0, opt.maxResults) : out;
  }

  // ---- Cross-References ----
  lookupXRefs(vIdx, minVotes, otherTestamentOnly, maxResults) {
    if (!this.xrefLoaded || vIdx < 0 || vIdx >= this.verseTexts.length) return [];
    const selfNT = this.verseBook[vIdx] >= FIRST_NT_BOOK;
    const map = new Map();

    const add = (startV, endV, votes, dir) => {
      if (votes < minVotes) return;
      if (otherTestamentOnly && (this.verseBook[startV] >= FIRST_NT_BOOK) === selfNT) return;
      const key = (startV << 16) | endV;
      const existing = map.get(key);
      if (existing) {
        if (existing.direction !== dir) existing.direction = 'Both ways';
        if (votes > existing.votes) existing.votes = votes;
      } else {
        map.set(key, { startVerse: startV, endVerse: endV, votes, direction: dir });
      }
    };

    for (let i = this.outFirst[vIdx]; i < this.outFirst[vIdx + 1]; i++) {
      const r = this.outList[i];
      add(this.xrefToStart[r], this.xrefToEnd[r], this.xrefVotes[r], 'Refers to');
    }
    for (let i = this.inFirst[vIdx]; i < this.inFirst[vIdx + 1]; i++) {
      const r = this.inList[i];
      const fv = this.xrefFrom[r];
      if (fv === vIdx) continue;
      add(fv, fv, this.xrefVotes[r], 'Referred to by');
    }

    const list = Array.from(map.values());
    list.sort((a, b) => (b.votes - a.votes) || (a.startVerse - b.startVerse));
    const sliced = maxResults > 0 ? list.slice(0, maxResults) : list;
    return sliced.map(it => {
      const lines = [];
      const limit = Math.min(it.endVerse, it.startVerse + 9);
      for (let v = it.startVerse; v <= limit; v++) lines.push(this.verseTexts[v]);
      if (it.endVerse > limit) lines.push('... range continues');
      return {
        verse: it.startVerse,
        rangeRef: this.rangeRef(it.startVerse, it.endVerse),
        direction: it.direction,
        testament: this.verseBook[it.startVerse] >= FIRST_NT_BOOK ? 'NT' : 'OT',
        votes: it.votes,
        text: lines.join('\n')
      };
    });
  }

  // ---- Words in Verse & Number 3 / 7 Analysis ----
  getVerseWordsAndNumbers(vIdx, activeSearch) {
    const s = this.verseTokStart[vIdx];
    const cnt = this.verseTokCount[vIdx];
    const e = s + cnt;
    const b = this.verseBook[vIdx];
    const ci = this.verseChapIdx[vIdx];
    const txt = this.verseTexts[vIdx];

    let letters = 0;
    for (let i = 0; i < txt.length; i++) if (isAsciiLetter(txt.charCodeAt(i))) letters++;

    const order = [];
    const inVerse = new Map();
    let sumAll = 0, sumDistinct = 0, sumNonStop = 0, sumVerseCounts = 0;

    for (let k = s; k < e; k++) {
      const wid = this.tokWordId[k];
      sumAll += this.wordTokenCount[wid];
      if (!inVerse.has(wid)) {
        order.push(wid);
        inVerse.set(wid, 1);
        sumDistinct += this.wordTokenCount[wid];
        sumVerseCounts += this.wordVerseCount[wid];
        if (!this.isStop[wid]) sumNonStop += this.wordTokenCount[wid];
      } else {
        inVerse.set(wid, inVerse.get(wid) + 1);
      }
    }

    const verseWords = order.map(wid => ({
      word: this.words[wid],
      inVerse: inVerse.get(wid),
      inBible: this.wordTokenCount[wid],
      verses: this.wordVerseCount[wid],
      isStop: !!this.isStop[wid]
    }));

    const makeRow = (label, category, inV, total, extra = '') => ({
      label,
      category,
      inVerse: inV,
      total,
      times3: total * 3,
      div3Text: formatDiv(total, 3),
      times7: total * 7,
      div7Text: formatDiv(total, 7),
      exact3: total > 0 && total % 3 === 0,
      exact7: total > 0 && total % 7 === 0,
      exact21: total > 0 && total % 21 === 0,
      note: divisibilityNote(total, extra)
    });

    const numberRows = [
      makeRow('Words in verse (total)', 'Total', 0, cnt),
      makeRow('Distinct words in verse', 'Total', 0, order.length),
      makeRow('Letters in verse (A-Z)', 'Total', 0, letters),
      makeRow('Sum of Bible counts (all verse words)', 'Total', 0, sumAll),
      makeRow('Sum of Bible counts (distinct words)', 'Total', 0, sumDistinct),
      makeRow('Sum of Bible counts (non-stop words)', 'Total', 0, sumNonStop),
      makeRow('Sum of verse counts (distinct words)', 'Total', 0, sumVerseCounts),
      makeRow(`Words in ${this.chapterRef(ci)}`, 'Total', 0, this.chapters[ci].tokenCount),
      makeRow(`Verses in ${this.chapterRef(ci)}`, 'Total', 0, this.chapters[ci].lastVerse - this.chapters[ci].firstVerse + 1),
      makeRow(`Words in ${this.books[b].name}`, 'Total', 0, this.books[b].tokenCount),
      makeRow(`Verses in ${this.books[b].name}`, 'Total', 0, this.books[b].lastVerse - this.books[b].firstVerse + 1)
    ];

    if (activeSearch && !activeSearch.message && activeSearch.query) {
      numberRows.push(makeRow('Search: matching verses', 'Search', 0, activeSearch.matchCount));
      numberRows.push(makeRow('Search: total occurrences', 'Search', 0, activeSearch.totalOccurrences));
      for (const tm of activeSearch.termsSummary || []) {
        numberRows.push(makeRow(`Search term "${tm.display}"`, 'Search', 0, tm.occurrences));
      }
    }

    for (const wid of order) {
      numberRows.push(makeRow(
        this.words[wid],
        'Word',
        inVerse.get(wid),
        this.wordTokenCount[wid],
        this.isStop[wid] ? 'stop word' : ''
      ));
    }

    return { verseWords, numberRows };
  }

  getChapterData(ci) {
    const c = this.chapters[ci];
    const verses = [];
    for (let v = c.firstVerse; v <= c.lastVerse; v++) {
      verses.push({ index: v, num: this.verseNum[v], text: this.verseTexts[v] });
    }
    return {
      chapterIndex: ci,
      ref: this.chapterRef(ci),
      book: c.book,
      chapter: c.chapter,
      tokenCount: c.tokenCount,
      verses
    };
  }
}

// ---- Web Worker message bridge (also exportable for Node verification) ----
const engine = new KJVEngine();

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async (ev) => {
    const { id, type, payload } = ev.data || {};
    try {
      if (type === 'init') {
        const kjvUrl = new URL('../data/KJV.txt', self.location.href).href;
        const xrefUrl = new URL('../data/xrefs.bin', self.location.href).href;

        // Start fetching xrefs.bin in the background (never blocks initial Bible render)
        const xrefPromise = fetch(xrefUrl, { cache: 'force-cache' }).catch(() => null);

        let kjvText;
        if (payload?.kjvBuffer instanceof ArrayBuffer) {
          kjvText = new TextDecoder('utf-8').decode(payload.kjvBuffer);
        } else {
          const kjvRes = await fetch(kjvUrl, { cache: 'force-cache' });
          if (!kjvRes.ok) throw new Error(`Could not load KJV.txt (${kjvRes.status})`);
          kjvText = await kjvRes.text();
        }
        const stats = engine.loadBibleText(kjvText);
        engine.setStopWords(payload?.stopWords || []);

        // Resolve VOTD + starting verse + initial chapter in the same init RPC (0 extra round-trips)
        const votdVerseIndex = payload?.votdRef ? engine.parseReference(payload.votdRef) : -1;
        let startVerseIndex = -1;
        let resolvedFromHash = false;
        if (payload?.hashRef) {
          startVerseIndex = engine.parseReference(payload.hashRef);
          if (startVerseIndex >= 0) resolvedFromHash = true;
        }
        if (startVerseIndex < 0 && payload?.lastBook !== undefined) {
          startVerseIndex = engine.findVerse(payload.lastBook, payload.lastChapter || 1, payload.lastVerse || 1);
        }
        if (startVerseIndex < 0) startVerseIndex = 0;

        const startCi = engine.verseChapIdx[startVerseIndex];
        const initialVerse = {
          verseIndex: startVerseIndex,
          ref: engine.verseRef(startVerseIndex),
          text: engine.verseTexts[startVerseIndex],
          book: engine.verseBook[startVerseIndex],
          chapterNum: engine.verseChapter[startVerseIndex],
          verseNum: engine.verseNum[startVerseIndex],
          chapterIndex: startCi,
          chapter: engine.getChapterData(startCi)
        };

        // Respond immediately so the UI paints the Bible tree and chapter text without waiting on xrefs.bin
        self.postMessage({
          id,
          ok: true,
          data: {
            ...stats,
            xrefLoaded: false,
            xrefCount: 0,
            xrefLoading: true,
            books: engine.books,
            chapters: engine.chapters,
            votdVerseIndex,
            startVerseIndex,
            resolvedFromHash,
            initialVerse
          }
        });

        // Finish loading & indexing xrefs.bin asynchronously in the background
        xrefPromise.then(async xrefRes => {
          let xrefInfo = { loaded: false, count: 0 };
          if (xrefRes && xrefRes.ok) {
            const buf = await xrefRes.arrayBuffer();
            xrefInfo = engine.loadXRefsBinary(buf);
          }
          self.postMessage({
            event: 'xrefsReady',
            data: { xrefLoaded: xrefInfo.loaded, xrefCount: xrefInfo.count }
          });
        }).catch(() => {
          self.postMessage({
            event: 'xrefsReady',
            data: { xrefLoaded: false, xrefCount: 0 }
          });
        });
      } else if (type === 'getXRefs') {
        const v = payload.verseIndex;
        const xrefs = engine.lookupXRefs(v, payload.minVotes || 0, !!payload.otherTestamentOnly, payload.maxResults || 50);
        self.postMessage({ id, ok: true, data: { verseIndex: v, xrefs } });
      } else if (type === 'setStopWords') {
        engine.setStopWords(payload.stopWords || []);
        self.postMessage({ id, ok: true });
      } else if (type === 'getChapter') {
        self.postMessage({ id, ok: true, data: engine.getChapterData(payload.chapterIndex) });
      } else if (type === 'getVerseDetail') {
        const v = payload.verseIndex;
        const t0 = performance.now();
        const ci = engine.verseChapIdx[v];
        const chapter = engine.getChapterData(ci);
        const similar = engine.findSimilar(v, payload.compareOpt);
        const phrases = engine.findSharedPhrases(v, payload.compareOpt);
        const xrefs = engine.lookupXRefs(v, payload.minVotes || 0, !!payload.compareOpt.otherTestamentOnly, payload.compareOpt.maxResults || 50);
        const { verseWords, numberRows } = engine.getVerseWordsAndNumbers(v, payload.activeSearch || null);

        // Verse-word highlights for compare panels
        const compareHighlightWords = verseWords
          .filter(w => payload.compareOpt.includeStopWords || !w.isStop)
          .map(w => w.word);

        // When no user search is active, also compute verse-word Bible-wide counts
        let verseStats = null;
        if (payload.computeVerseCounts) {
          const qWords = compareHighlightWords.length > 0 ? compareHighlightWords : verseWords.map(w => w.word);
          verseStats = engine.executeSearch(qWords.join(' '), {
            mode: 'any',
            scope: 'bible',
            scopeBook: engine.verseBook[v],
            scopeChapterIndex: ci,
            includeStopWords: true,
            caseSensitive: false,
            wholeWords: true,
            includePossessives: payload.includePossessives !== false,
            includeSupplied: payload.compareOpt.includeSupplied !== false,
            maxDisplay: 1
          });
          verseStats.summaryText = `SELECTED VERSE WORD COUNTS (${engine.verseRef(v)} - type in Search above to count custom search terms)\n\n${verseStats.summaryText}`;
        }

        self.postMessage({
          id,
          ok: true,
          data: {
            verseIndex: v,
            ref: engine.verseRef(v),
            text: engine.verseTexts[v],
            book: engine.verseBook[v],
            chapterNum: engine.verseChapter[v],
            verseNum: engine.verseNum[v],
            chapterIndex: ci,
            chapter,
            similar,
            phrases,
            xrefs,
            verseWords,
            numberRows,
            compareHighlightWords,
            verseStats,
            elapsedMs: Math.round(performance.now() - t0)
          }
        });
      } else if (type === 'search') {
        const res = engine.executeSearch(payload.query, payload.options);
        let numberRows = null;
        if (payload.verseIndex >= 0) {
          numberRows = engine.getVerseWordsAndNumbers(payload.verseIndex, res).numberRows;
        }
        self.postMessage({ id, ok: true, data: { search: res, numberRows } });
      } else if (type === 'parseRef') {
        const idx = engine.parseReference(payload.ref);
        self.postMessage({ id, ok: true, data: { verseIndex: idx } });
      } else if (type === 'findVerse') {
        const idx = engine.findVerse(payload.book, payload.chapter, payload.verse);
        self.postMessage({ id, ok: true, data: { verseIndex: idx } });
      } else if (type === 'getVerseText') {
        const v = payload.verseIndex;
        self.postMessage({
          id,
          ok: true,
          data: {
            ref: engine.verseRef(v),
            text: engine.verseTexts[v],
            wordCount: engine.verseTokCount[v]
          }
        });
      }
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { KJVEngine };
}
