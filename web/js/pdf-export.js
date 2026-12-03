// pdf-export.js - Opens a clean, printable multi-page Research Report (Save as PDF via browser print).
// Follows the active on-screen theme & dark mode via CSS variables; switches to clean light layout ONLY in @media print.

import { escapeHtml } from './highlighter.js?v=243';

function num(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function readActiveThemeTokens() {
  const rootCs = getComputedStyle(document.documentElement);
  const bodyCs = getComputedStyle(document.body);
  const pick = (name, fallback = '') => (bodyCs.getPropertyValue(name) || rootCs.getPropertyValue(name) || fallback).trim();
  const isDark = document.body.classList.contains('dark') || document.documentElement.classList.contains('dark');
  return {
    isDark,
    bgSurface: pick('--bg-surface'),
    bgSurfaceAlt: pick('--bg-surface-alt'),
    bgHeader: pick('--bg-header'),
    bgChrome: pick('--bg-chrome'),
    bgExact21: pick('--bg-exact21'),
    bgActiveVerse: pick('--bg-active-verse'),
    textPrimary: pick('--text-primary'),
    textMuted: pick('--text-muted'),
    textHeader: pick('--text-header'),
    textExact21: pick('--text-exact21'),
    textOnAccent: pick('--text-on-accent'),
    accent: pick('--accent'),
    border: pick('--border'),
    borderStrong: pick('--border-strong'),
    scrollbarTrack: pick('--scrollbar-track'),
    scrollbarThumb: pick('--scrollbar-thumb')
  };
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
    maxSearchVerses = 200,
    onBlocked = null,
    targetWindow = null
  } = report;

  const nowStr = new Date().toLocaleString();
  const win = targetWindow || window.open('', '_blank', 'width=960,height=800');
  if (!win) {
    if (typeof onBlocked === 'function') {
      onBlocked('Pop-up Blocked', 'Your browser blocked the Research Report window. Please allow pop-ups for kjvtruth.org to open and print the PDF report.');
    }
    return false;
  }

  const th = readActiveThemeTokens();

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
      <div class="tbl-scroll">
        <table>
          <thead><tr><th>Book</th><th class="num">Verses</th><th class="num">Hits</th><th class="num">% of hits</th><th class="num">Hits / 1,000 words</th></tr></thead>
          <tbody>${bookRows}</tbody>
        </table>
      </div>

      <h2>8. Counts by Chapter</h2>
      <div class="tbl-scroll">
        <table>
          <thead><tr><th>Chapter</th><th class="num">Verses</th><th class="num">Hits</th><th class="num">% of hits</th><th class="num">Hits / 1,000 words</th></tr></thead>
          <tbody>${chapRows}</tbody>
        </table>
      </div>
      ${searchHtml}
    `;
  }

  win.document.write(`<!DOCTYPE html>
<html lang="en"${th.isDark ? ' class="dark"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>KJV Truth Research Report - ${escapeHtml(ref)}</title>
<style>
  :root {
    --bg-surface: ${th.bgSurface};
    --bg-surface-alt: ${th.bgSurfaceAlt};
    --bg-header: ${th.bgHeader};
    --bg-chrome: ${th.bgChrome};
    --bg-exact21: ${th.bgExact21};
    --bg-active-verse: ${th.bgActiveVerse};
    --text-primary: ${th.textPrimary};
    --text-muted: ${th.textMuted};
    --text-header: ${th.textHeader};
    --text-exact21: ${th.textExact21};
    --text-on-accent: ${th.textOnAccent};
    --accent: ${th.accent};
    --border: ${th.border};
    --border-strong: ${th.borderStrong};
    --scrollbar-track: ${th.scrollbarTrack};
    --scrollbar-thumb: ${th.scrollbarThumb};
    color-scheme: ${th.isDark ? 'dark' : 'light'};
  }
  * { box-sizing: border-box; scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track); scrollbar-width: thin; }
  body {
    font-family: "Segoe UI", Arial, sans-serif;
    background: var(--bg-surface);
    color: var(--text-primary);
    margin: 0;
    padding: 0 20px 28px;
    font-size: 10.5pt;
    line-height: 1.45;
  }
  .toolbar {
    position: sticky;
    top: 0;
    z-index: 10;
    background: var(--accent);
    color: var(--text-on-accent);
    padding: 10px 16px;
    margin: 0 -20px 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .toolbar button {
    background: var(--bg-surface);
    color: var(--text-primary);
    border: 1px solid var(--border-strong);
    padding: 6px 14px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    border-radius: 2px;
  }
  h1 { color: var(--text-header); margin: 0 0 4px; font-size: 18pt; }
  .subtitle { color: var(--text-muted); font-size: 9pt; border-bottom: 2px solid var(--accent); padding-bottom: 8px; margin-bottom: 16px; }
  h2 { color: var(--text-header); font-size: 12.5pt; border-bottom: 1px solid var(--border); padding-bottom: 3px; margin: 18px 0 8px; page-break-after: avoid; }
  .verse-main { background: var(--bg-surface-alt); border-left: 3px solid var(--accent); padding: 10px 14px; margin: 8px 0 14px; font-size: 11.5pt; }
  .verse-block { margin-bottom: 9px; page-break-inside: avoid; }
  .v-head { font-weight: 700; color: var(--text-header); font-size: 9.5pt; }
  .v-text { margin: 2px 0 2px 10px; }
  .v-meta { margin-left: 10px; color: var(--text-muted); font-style: italic; font-size: 9pt; }
  .tbl-scroll { width: 100%; max-width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; margin-bottom: 12px; }
  table { width: max-content; min-width: 100%; border-collapse: collapse; font-size: 8.5pt; }
  th, td { border: 1px solid var(--border); padding: 4px 7px; text-align: left; }
  th { background: var(--bg-header); color: var(--text-header); }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.exact21 { background: var(--bg-exact21); color: var(--text-exact21); font-weight: 700; }
  tr.exact7 { background: var(--bg-active-verse); }
  tr.total-row { background: var(--bg-header); font-weight: 700; }
  pre.summary-pre { font-family: Consolas, monospace; font-size: 8.5pt; background: var(--bg-surface-alt); color: var(--text-primary); border: 1px solid var(--border); padding: 10px; white-space: pre-wrap; word-break: break-word; }
  .muted { color: var(--text-muted); font-style: italic; }
  footer { margin-top: 24px; border-top: 1px solid var(--border); padding-top: 8px; font-size: 8.5pt; color: var(--text-muted); }

  /* Clean ink-friendly light layout ONLY when printing to paper / PDF */
  @media print {
    :root {
      --bg-surface: #FFFFFF;
      --bg-surface-alt: #F7F8FA;
      --bg-header: #EEF2F7;
      --bg-chrome: #FFFFFF;
      --bg-exact21: #FFF8DC;
      --bg-active-verse: #F6FBF6;
      --text-primary: #111111;
      --text-muted: #555555;
      --text-header: #1B365D;
      --text-exact21: #7A4B00;
      --text-on-accent: #FFFFFF;
      --accent: #1B365D;
      --border: #CCCCCC;
      --border-strong: #999999;
      color-scheme: light;
    }
    .toolbar { display: none; }
    body { margin: 12mm; padding: 0; }
    .tbl-scroll { overflow: visible; }
    table { width: 100%; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>KJV Truth</strong> &mdash; Research Report Preview (${escapeHtml(ref)})</span>
    <button id="btnPrintReport" type="button">Print / Save as PDF</button>
  </div>
  <h1>KJV Truth Research Report: ${escapeHtml(ref)}</h1>
  <div class="subtitle">Generated ${escapeHtml(nowStr)} &nbsp;|&nbsp; King James Bible (Pure Cambridge Edition)</div>

  <h2>1. Selected Verse</h2>
  <div class="verse-main"><strong>${escapeHtml(ref)}</strong> &mdash; ${escapeHtml(verseText)}</div>

  <h2>2. Word Totals &amp; Number 3 / Number 7 Analysis</h2>
  <div class="tbl-scroll">
    <table>
      <thead>
        <tr><th>Item / Word</th><th>Type</th><th class="num">Verse</th><th class="num">Total</th><th class="num">&times; 3</th><th class="num">&divide; 3</th><th class="num">&times; 7</th><th class="num">&divide; 7</th><th>Divisibility / Notes</th></tr>
      </thead>
      <tbody>${numberTrs}</tbody>
    </table>
  </div>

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
  win.document.getElementById('btnPrintReport')?.addEventListener('click', () => win.print());
  win.focus();
  return true;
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
