// verify_web_engine.js - Verifies web/js/engine.worker.js matches the Pascal engine with 0 mismatches.
const fs = require('fs');
const path = require('path');
const { KJVEngine } = require('../web/js/engine.worker.js');

const root = path.resolve(__dirname, '..');
const eng = new KJVEngine();
const kjv = fs.readFileSync(path.join(root, 'web', 'data', 'KJV.txt'), 'utf8');
const stats = eng.loadBibleText(kjv);
const xbuf = fs.readFileSync(path.join(root, 'web', 'data', 'xrefs.bin'));
const ab = xbuf.buffer.slice(xbuf.byteOffset, xbuf.byteOffset + xbuf.byteLength);
const xinfo = eng.loadXRefsBinary(ab);
eng.setStopWords(['the','and','of','to','in','a','that','is','for','as','it','be','he','his','i','unto','shall','they','with','all']);

console.log(`LOAD: verses=${stats.verseCount} books=${stats.bookCount} chapters=${stats.chapterCount} tokens=${stats.totalTokens} words=${stats.wordCount} loadMs=${stats.loadMs} xrefs=${xinfo.count}`);

const baseOpt = {
  mode: 'any', scope: 'bible', scopeBook: 0, scopeChapterIndex: 0,
  includeStopWords: true, caseSensitive: false, wholeWords: true,
  includePossessives: true, includeSupplied: true, maxDisplay: 10
};

const checks = [
  ['ci', 'God', 4470, 3891], ['ci', 'LORD', 7970, 6749], ['ci', 'Jesus', 983, 942], ['ci', 'Christ', 571, 532],
  ['ci', 'love', 311, 281], ['ci', 'faith', 247, 231], ['ci', 'grace', 170, 159], ['ci', 'the', 64016, 24123],
  ['ci', 'and', 51709, 23872], ['ci', 'heaven', 583, 551], ['ci', 'Israel', 2575, 2300], ['ci', 'David', 1139, 968],
  ['ci', 'Moses', 848, 784], ['ci', 'spirit', 505, 456], ['ci', 'joint-heirs', 1, 1], ['ci', 'God-ward', 3, 3],
  ['ci', 'sin', 448, 389], ['ci', 'blood', 447, 375], ['ci', 'amen', 78, 72], ['ci', 'selah', 75, 75],
  ['ci', 'hell', 54, 54], ['ci', 'mercy', 276, 261], ['ci', 'truth', 237, 224], ['ci', 'word', 699, 675], ['ci', 'light', 272, 235],
  ['cs', 'God', 4103, 3574], ['cs', 'GOD', 310, 300], ['cs', 'god', 57, 51],
  ['cs', 'LORD', 6580, 5555], ['cs', 'Lord', 1145, 1079], ['cs', 'lord', 245, 214],
  ['cs', 'Spirit', 169, 155], ['cs', 'spirit', 336, 309],
  ['phrase', 'son of man', 197, 193], ['phrase', 'holy ghost', 90, 89]
];

let bad = 0;
let totalMs = 0;

if (stats.verseCount !== 31102 || stats.bookCount !== 66 || stats.chapterCount !== 1189 || stats.totalTokens !== 790686) {
  bad++;
  console.error('MISMATCH Bible structure/token totals');
}

for (const [kind, q, expOcc, expV] of checks) {
  const opt = { ...baseOpt, caseSensitive: kind === 'cs', mode: kind === 'phrase' ? 'phrase' : 'any' };
  const r = eng.executeSearch(q, opt);
  totalMs += r.elapsedMs;
  const occ = r.termsSummary[0].occurrences;
  const vc = kind === 'phrase' ? r.matchCount : r.termsSummary[0].verseCount;
  if (occ !== expOcc || vc !== expV) {
    bad++;
    console.error(`MISMATCH ${kind} "${q}": got ${occ}/${vc}, expected ${expOcc}/${expV}`);
  }
}

const noPoss = eng.executeSearch('God', { ...baseOpt, includePossessives: false });
const possOnly = eng.executeSearch("God's", baseOpt);
if (noPoss.termsSummary[0].occurrences !== 4444 || possOnly.termsSummary[0].occurrences !== 26) {
  bad++;
  console.error(`MISMATCH possessives: ${noPoss.termsSummary[0].occurrences} / ${possOnly.termsSummary[0].occurrences}`);
}

const matt44 = eng.findVerse(eng.findBook('Matthew'), 4, 4);
const deut83 = eng.findVerse(eng.findBook('Deuteronomy'), 8, 3);
const ph = eng.findSharedPhrases(matt44, { includeStopWords: false, includeSupplied: true, minPhraseWords: 3, maxResults: 100, otherTestamentOnly: false });
const xr = eng.lookupXRefs(matt44, 0, false, 100);
if (!ph.some(p => p.verse === deut83)) { bad++; console.error('MISMATCH Matt 4:4 shared phrase with Deut 8:3'); }
if (!xr.some(x => x.verse === deut83)) { bad++; console.error('MISMATCH Matt 4:4 xref with Deut 8:3'); }

const { numberRows } = eng.getVerseWordsAndNumbers(0, null);
if (numberRows.length !== 19) { bad++; console.error('MISMATCH Gen 1:1 numberRows=' + numberRows.length); }

console.log(`WEB_ENGINE_CHECKS: ${checks.length + 5} checks, ${bad} mismatches, avg_search_ms=${(totalMs / checks.length).toFixed(1)}`);
process.exit(bad > 0 ? 1 : 0);
