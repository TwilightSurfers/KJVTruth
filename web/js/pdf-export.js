// pdf-export.js - Opens a clean, printable multi-page Research Report (Save as PDF via browser print).

import { escapeHtml } from './highlighter.js';

function num(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function exportResearchPdf(report) {
  const {
    ref,
    verseText,
    numberRows = [],
    similar = [],
    phrases = [],
    xrefs = [],
    stats = null,
    isUserSearch = false,
    searchVerses = [],
    maxSearchVerses = 200
  } = report;

  const nowStr = new Date().toLocaleString();
  const win = window.open('', '_blank', 'width=960,height=800');
  if (!win) {
    alert('Pop-up was blocked. Please allow pop-ups for this site to open the PDF report.');
    return;
  }

  const numberTrs = numberRows.map(r => `
    <tr class="${r.exact21 ? 'exact21' : r.exact7 ? 'exact7' : ''}">
      <td>${escapeHtml(r.label)}</td>
      <td>${escapeHtml(r.category)}</td>
      <td class="num">${r.inVerse > 0 ? r.inVerse : '-'}</td>
      <td class="num">${num(r.total)}</td>
      <td class="num">${num(r.times3)}</td>
      <td class="num">${escapeHtml(r.div3Text)}</td>
      <td class="num">${num(r.times7)}</td>
      <td class="num">${escapeHtml(r.div7Text)}</td>
      <td>${escapeHtml(r.note)}</td>
    </tr>`).join('');

  const similarHtml = similar.length === 0
    ? '<p class="muted">No similar verses found with the current Compare options.</p>'
    : similar.map(s => `
      <div class="verse-block">
        <div class="v-head">${escapeHtml(s.ref)} &nbsp;|&nbsp; ${s.score.toFixed(1)}% similar &nbsp;|&nbsp; ${s.sharedCount} shared words</div>
        <div class="v-text">${escapeHtml(s.text)}</div>
        <div class="v-meta">Shared: ${escapeHtml(s.sharedWords)}</div>
      </div>`).join('');

  const phrasesHtml = phrases.length === 0
    ? '<p class="muted">No shared phrases found with the current Compare options.</p>'
    : phrases.map(p => `
      <div class="verse-block">
        <div class="v-head">${escapeHtml(p.ref)} &nbsp;|&nbsp; ${p.wordCount} consecutive words (${p.contentWords} significant)</div>
        <div class="v-text">${escapeHtml(p.text)}</div>
        <div class="v-meta">Shared phrase: "${escapeHtml(p.phrase)}"</div>
      </div>`).join('');

  const xrefsHtml = xrefs.length === 0
    ? '<p class="muted">No cross references found with the current options.</p>'
    : xrefs.map(x => `
      <div class="verse-block">
        <div class="v-head">${escapeHtml(x.rangeRef)} &nbsp;|&nbsp; ${escapeHtml(x.direction)} &nbsp;|&nbsp; ${x.testament} &nbsp;|&nbsp; ${x.votes} votes</div>
        <div class="v-text">${escapeHtml(x.text)}</div>
      </div>`).join('');

  let statsHtml = '';
  if (stats && !stats.message) {
    const bookRows = (stats.bookRows || []).map(b => `
      <tr class="${b.isTotal ? 'total-row' : ''}">
        <td>${escapeHtml(b.name)}</td>
        <td class="num">${num(b.verses)}</td>
        <td class="num">${num(b.occ)}</td>
        <td class="num">${escapeHtml(b.pct)}</td>
        <td class="num">${escapeHtml(b.per1000)}</td>
      </tr>`).join('');

    const chapRows = (stats.chapterRows || []).map(c => `
      <tr>
        <td>${escapeHtml(c.name)}</td>
        <td class="num">${num(c.verses)}</td>
        <td class="num">${num(c.occ)}</td>
        <td class="num">${escapeHtml(c.pct)}</td>
        <td class="num">${escapeHtml(c.per1000)}</td>
      </tr>`).join('');

    const searchHtml = isUserSearch && searchVerses.length > 0
      ? `<h2>9. Search Results ("${escapeHtml(stats.query)}" &mdash; ${num(stats.matchCount)} matching verses)</h2>` +
        searchVerses.slice(0, maxSearchVerses).map(v => `
          <div class="verse-block">
            <div class="v-head">${escapeHtml(v.ref)} &nbsp;|&nbsp; ${v.occ} ${v.occ === 1 ? 'hit' : 'hits'}</div>
            <div class="v-text">${escapeHtml(v.text)}</div>
          </div>`).join('') +
        (searchVerses.length > maxSearchVerses
          ? `<p class="muted">... ${num(searchVerses.length - maxSearchVerses)} additional matching verses omitted.</p>`
          : '')
      : '';

    statsHtml = `
      <h2>6. ${isUserSearch ? `Search Counts Summary ("${escapeHtml(stats.query)}")` : `Verse Words Counts Summary (${escapeHtml(ref)})`}</h2>
      <pre class="summary-pre">${escapeHtml(stats.summaryText || '')}</pre>

      <h2>7. Counts by Book</h2>
      <table>
        <thead><tr><th>Book</th><th class="num">Verses</th><th class="num">Hits</th><th class="num">% of hits</th><th class="num">Hits / 1,000 words</th></tr></thead>
        <tbody>${bookRows}</tbody>
      </table>

      <h2>8. Counts by Chapter</h2>
      <table>
        <thead><tr><th>Chapter</th><th class="num">Verses</th><th class="num">Hits</th><th class="num">% of hits</th><th class="num">Hits / 1,000 words</th></tr></thead>
        <tbody>${chapRows}</tbody>
      </table>
      ${searchHtml}
    `;
  }

  win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>KJV Truth Research Report - ${escapeHtml(ref)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #111; margin: 24px 32px; font-size: 10.5pt; line-height: 1.42; }
  .toolbar { position: sticky; top: 0; background: #1B365D; color: #fff; padding: 10px 16px; margin: -24px -32px 20px; display: flex; justify-content: space-between; align-items: center; }
  .toolbar button { background: #fff; color: #1B365D; border: 0; padding: 6px 14px; font-weight: 600; cursor: pointer; border-radius: 3px; }
  h1 { color: #1B365D; margin: 0 0 4px; font-size: 18pt; }
  .subtitle { color: #555; font-size: 9pt; border-bottom: 2px solid #1B365D; padding-bottom: 8px; margin-bottom: 16px; }
  h2 { color: #8B0000; font-size: 12.5pt; border-bottom: 1px solid #CCC; padding-bottom: 3px; margin: 18px 0 8px; page-break-after: avoid; }
  .verse-main { background: #F7F8FA; border-left: 3px solid #1B365D; padding: 10px 14px; margin: 8px 0 14px; font-size: 11.5pt; }
  .verse-block { margin-bottom: 9px; page-break-inside: avoid; }
  .v-head { font-weight: 700; color: #1B365D; font-size: 9.5pt; }
  .v-text { margin: 2px 0 2px 10px; }
  .v-meta { margin-left: 10px; color: #555; font-style: italic; font-size: 9pt; }
  table { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-bottom: 12px; }
  th, td { border: 1px solid #CCC; padding: 3px 6px; text-align: left; }
  th { background: #EEF2F7; color: #1B365D; }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.exact21 { background: #FFF8DC; font-weight: 700; }
  tr.exact7 { background: #F6FBF6; }
  tr.total-row { background: #EEF2F7; font-weight: 700; }
  pre.summary-pre { font-family: Consolas, monospace; font-size: 8.5pt; background: #FAFAFA; border: 1px solid #DDD; padding: 10px; white-space: pre-wrap; }
  .muted { color: #666; font-style: italic; }
  footer { margin-top: 24px; border-top: 1px solid #CCC; padding-top: 8px; font-size: 8.5pt; color: #555; }
  @media print {
    .toolbar { display: none; }
    body { margin: 12mm; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>KJV Truth</strong> &mdash; Research Report Preview (${escapeHtml(ref)})</span>
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
  <h1>KJV Truth Research Report: ${escapeHtml(ref)}</h1>
  <div class="subtitle">Generated ${escapeHtml(nowStr)} &nbsp;|&nbsp; King James Bible (Pure Cambridge Edition)</div>

  <h2>1. Selected Verse</h2>
  <div class="verse-main"><strong>${escapeHtml(ref)}</strong> &mdash; ${escapeHtml(verseText)}</div>

  <h2>2. Word Totals &amp; Number 3 / Number 7 Analysis</h2>
  <table>
    <thead>
      <tr><th>Item / Word</th><th>Type</th><th class="num">Verse</th><th class="num">Total</th><th class="num">&times; 3</th><th class="num">&divide; 3</th><th class="num">&times; 7</th><th class="num">&divide; 7</th><th>Divisibility / Notes</th></tr>
    </thead>
    <tbody>${numberTrs}</tbody>
  </table>

  <h2>3. Similar Verses (${similar.length})</h2>
  ${similarHtml}

  <h2>4. Shared Phrases (${phrases.length})</h2>
  ${phrasesHtml}

  <h2>5. Cross References (${xrefs.length})</h2>
  ${xrefsHtml}

  ${statsHtml}

  <footer>
    KJV Truth &mdash; Elmer Twilley Jr. (Twilight Surfers Development) &nbsp;|&nbsp;
    Bible Text: Pure Cambridge Edition (www.BibleProtector.com) &nbsp;|&nbsp;
    Cross-References: OpenBible.info (CC-BY)
  </footer>
</body>
</html>`);
  win.document.close();
  win.focus();
}

export function exportTextFile(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
