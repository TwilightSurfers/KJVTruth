# Changelog

All notable changes to **KJV Truth** by Elmer Twilley Jr. (Twilight Surfers Development).

## [1.1.0] - 2026-11-28

### Added
- **PDF Research Report Export** (`src/pdfreport.pas`, **File → Export PDF Report...** / `Ctrl+P` / top-bar button): Generates a multi-page `.pdf` report using FPC's built-in `fppdf` containing the selected verse, Number 3 & 7 analysis, similar verses, shared phrases, cross-references, counts summary, counts by book, counts by chapter, and active search results.
- **Numbers (3 & 7) Tab** (`src/numberstats.pas`, `tsNumbers` / `lvNumbers`): Multiplies and divides every word total in the selected verse—plus verse, chapter, book, and search totals—by **3** and **7**, showing exact products, quotients, remainders, and divisibility highlights (`÷3`, `÷7`, `÷21`).

### Fixed
- **Bottom Counts Tabs Always Populated & Visible:** **Counts summary**, **Counts by book**, and **Counts by chapter** now automatically display Bible-wide counts for the selected verse's words whenever the search box is empty (switching to custom search counts as soon as you search), and `Panel3` enforces a minimum height (`140px`) so the tabs never collapse out of view.

## [1.0.0] - 2026-11-28

### Added
- **Modular architecture** under `src/` separating Bible data, search engine, verse comparison, cross-references, highlight rules, custom highlighter, settings, result formatting, and forms.
- **Live search-as-you-type** in the top panel (`Panel1`) with configurable debounce delay, minimum characters, search modes (*All Words*, *Any Word*, *Exact Phrase*), scopes (*Whole Bible*, *Old Testament*, *New Testament*, *Current Book*, *Current Chapter*), wildcards, and possessive/supplied-word toggles.
- **Stop-word management** with a checkable **Search → Include Stop Words** and **Compare → Include Stop Words** menu toggle, plus plain-text `stopwords.txt` editable on the Settings page.
- **Detailed, 100% accurate statistics** in the bottom panel (`Panel3`):
  - *Counts summary* (totals, percentages, frequency, OT/NT split, first/last/max verse, chapter/book peaks, word-form breakdown).
  - *Counts by book* and *Counts by chapter* sortable tables with hits per 1,000 words and per-term columns.
  - Export results to plain text.
- **Verse comparison & cross-reference study**:
  - IDF-weighted *Similar verses* engine.
  - Consecutive-word *Shared phrases* detector for OT-in-NT quotations and parallels.
  - Integrated OpenBible.info *Cross references* (`cross_references.txt`, 344,794 entries) with bidirectional lookup and *Other Testament Only* filter.
  - *Words in verse* side panel with Bible-wide frequency counts.
- **Custom SynEdit highlighter (`TKJVHighlighter`)** for biblical names and phrases, configurable in **Tools → Settings → Highlighted names** with live preview and plain-text `highlights.ini` storage.
- **Lazarus Human-Editable App compliance** (`Lazurus-Pascal-Skill/SKILL.md`):
  - All visual commands wired through `TActionList` actions.
  - Full `TMainMenu` and popup menus bound to actions.
  - `TStatusBar` with live Insert (`INS`/`OVR`), Caps Lock (`CAPS`), and Num Lock (`NUM`) indicators.
  - `TTrayIcon` minimize-to-tray support with action-bound tray menu.
  - Confirm-before-exit dialog on `OnCloseQuery`.
  - Plain-text configuration files (`kjvtruth.ini`, `highlights.ini`, `stopwords.txt`).
- **Automated test suite & independent verification** (`tests/KJVTruthTests.lpr`, `tests/verify_counts.ps1`) and build log (`docs/BUILD_LOG.txt`).
