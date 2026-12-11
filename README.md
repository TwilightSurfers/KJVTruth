# KJV Truth

**KJV Only Electronic Bible — KJV Truth Revealed**

A fast, human-editable Lazarus / Free Pascal desktop application for studying the King James Version (Pure Cambridge Edition) of the Bible. Compare any verse you are reading with similar verses, shared phrases (including Old Testament quotations in the New Testament), and cross-references, while running live search-as-you-type queries with 100% accurate occurrence counts.

**Author:** Elmer Twilley Jr. (Twilight Surfers Development)  
**Repository:** https://github.com/TwilightSurfers/KJVTruth

---

## Features

- **Verse Comparison & Cross-References**
  - **Similar Verses:** Ranks verses across the Bible by inverse-document-frequency (IDF) word weight so rare names and key doctrinal terms carry more weight than common words.
  - **Shared Phrases:** Finds the longest consecutive runs of shared words between the selected verse and every other verse (ideal for spotting Old Testament passages quoted in the New Testament, repeated sayings, and parallel accounts).
  - **Cross-References:** Integrates over 344,000 community-verified cross-references (`cross_references.txt`), showing both outgoing references (*Refers to*) and incoming references (*Referred to by*), with an optional **Other Testament Only** filter.
  - **Words in Verse Panel:** Lists every word in the selected verse with its count in the verse, total Bible-wide occurrences, and verse count; double-click any word to search it.

- **Live Search-As-You-Type (Top Panel)**
  - Updates results automatically as you type (configurable minimum character count and debounce delay), or immediately on `Enter` / **Search Now**.
  - Supports **All Words**, **Any Word**, and **Exact Phrase** modes, quoted phrases (`"son of man"`), wildcards (`bless*`, `?od`), and possessive-only queries (`God's`).
  - Scope filters: **Whole Bible**, **Old Testament**, **New Testament**, **Current Book**, and **Current Chapter**.
  - Main menu checkable options under **Search** and **Compare**:
    - **Include Stop Words** (off by default so common words like *the*, *and*, *of* are excluded unless desired)
    - **Case Sensitive** (`LORD` vs. `Lord` vs. `lord`)
    - **Whole Words Only** vs. substring matching
    - **Count Possessive Forms** (`God’s`, `sons’`)
    - **Count Supplied [italic] Words** (KJV bracketed supplied words)

- **Detailed, 100% Accurate Counts & Numbers (3 & 7) Tab (Bottom Panel)**
  - **Counts Summary:** Automatically populates for the selected verse's words even before typing a search, and switches to custom search statistics whenever a search is active. Shows totals in scope and matching verses, chapter/book coverage, OT vs. NT split, percentage & *1 in N words* frequency, first/last/max verse, peak chapter/book, and exact capitalized word-form counts.
  - **Counts by Book** & **Counts by Chapter:** Sortable tables of verses, hits, % of all hits, hits per 1,000 words, and per-term columns (double-click any chapter to jump straight to it).
  - **Numbers (3 & 7) Tab:** Multiplies (`× 3`, `× 7`) and divides (`÷ 3`, `÷ 7`, with exact remainders and divisibility flags for `÷ 3`, `÷ 7`, and `÷ 21`) every word total in the selected verse as well as verse, chapter, book, and active search totals.
  - **Export Results & PDF Research Reports:** Save search results to plain text (**File → Export Results**) or generate a complete multi-page `.pdf` research report (**File → Export PDF Report**, `Ctrl+P`, or the top-bar button) containing the verse, 3 & 7 number table, similar verses, shared phrases, cross-references, counts summary, counts by book, counts by chapter, and active search results.

- **Flexible Custom Name Highlighter**
  - Custom `TSynEdit` highlighter (`TKJVHighlighter`) that highlights important biblical names and phrases (*God / LORD*, *Jesus Christ*, *Holy Spirit*, *Patriarchs and prophets*, *Apostles and disciples*, *Adversary*) alongside active search hits.
  - Managed via **Tools → Settings → Highlighted names** with live preview, custom groups, colors, bold/italic styles, case-sensitivity, enable/disable checkboxes, and priority ordering.

- **Modern Look, Custom Bible Icon & Full Dark Mode**
  - Custom multi-resolution Holy Bible application icon (16×16 through 256×256) embedded in the executable, taskbar, title bar, and system tray.
  - **Full Dark Mode** (**View → Dark Mode**, `Ctrl+D`, or from the system tray menu): uses Windows 10/11 native dark title bars (`DwmSetWindowAttribute`), native dark scrollbars and explorer styling (`SetWindowTheme`), a modern slate/charcoal palette across every form and control, and automatic contrast-lifting for highlighted biblical names.
  - **Runtime Window & Layout Persistence (`kjvtruth.ini`):** Remembers window location (with multi-monitor safety), normal vs. maximized state, active tabs, and every draggable splitter position (Bible tree width, words-in-verse panel width, reader height, and bottom counts panel height), restoring them cleanly at startup.

- **Human-Editable Lazarus Desktop Architecture**
  - Built in full compliance with `Lazurus-Pascal-Skill/SKILL.md`:
    - Plain-text, human-editable source (`.pas`, `.lfm`, `.lpi`, `.lpr`) and plain-text config files (`kjvtruth.ini`, `highlights.ini`, `stopwords.txt`) stored next to the executable.
    - All visual commands routed through `TActionList` actions bound to the `TMainMenu`, buttons, speed buttons, and popup menus.
    - `TStatusBar` displaying live status, search stats, and keyboard lock states (`INS`/`OVR`, `CAPS`, `NUM`).
    - `TTrayIcon` with minimize-to-tray support and a tray popup menu bound to the same actions.
    - Confirm-before-exit prompt via `OnCloseQuery`.

---

## Project Structure

```text
KJVTruth-Bible/
├── KJVTruth.lpi              # Lazarus project file
├── KJVTruth.lpr              # Main program entry point
├── KJVTruth.ico / .res       # Application icon and Windows resources
├── KJV.txt                   # KJV Pure Cambridge Edition text (31,102 verses)
├── cross_references.txt      # OpenBible.info cross-reference table (344,794 entries)
├── highlights.ini            # Plain-text highlight group definitions
├── stopwords.txt             # Plain-text stop word list
├── src/
│   ├── bibledata.pas         # KJV loader, exact tokenizer, inverted index
│   ├── searchengine.pas      # Word/phrase/wildcard search & exact statistics
│   ├── compareengine.pas     # IDF verse similarity & shared-phrase detection
│   ├── crossrefs.pas         # Cross-reference loader & bidirectional lookup
│   ├── highlightrules.pas    # Editable highlight rules & INI persistence
│   ├── kjvhighlighter.pas    # Custom TSynEdit highlighter for names & hits
│   ├── appsettings.pas       # Plain-text INI/TXT settings manager
│   ├── resultview.pas        # Text formatting and ListView population
│   ├── numberstats.pas       # Number 3 & 7 multiplication/division analysis
│   ├── pdfreport.pas         # Multi-page PDF research report exporter
│   ├── apptheme.pas          # Full Light/Dark theme engine (Win10/11 DWM & UxTheme)
│   ├── kjvunitmain.pas/.lfm  # Main application window
│   └── settingsform.pas/.lfm # Settings dialog (Highlights, Stop Words, Options)
├── tests/
│   ├── KJVTruthTests.lpr     # Console unit & consistency test suite
│   └── verify_counts.ps1     # Independent regex verification against KJV.txt
├── docs/
│   ├── BUILD_LOG.txt         # Latest clean build and verification output
│   └── SHARE_LINKS.md        # Cloudflare Pages Function /v/... dynamic share-link architecture
├── functions/
│   └── v/[[path]].js         # Cloudflare Pages Function for dynamic verse Open Graph previews
├── scripts/
│   ├── build_data.ps1        # Script to repack KJV.txt, xrefs.bin, and icons into web/
│   ├── build_carols.py       # Reproducible builder for web/data/carols.json (PG #72492 & #59263)
│   ├── build_prayers.py      # Deterministic KJV biblical prayers builder (web/data/prayers.json)
│   ├── fetch_sources.py      # Fetches Strong's 1890, Webster 1828, KJV USFX & Easton 1897
│   ├── build_db.py           # Builds build/biblical_reference.db & First Mentions index
│   └── export_web_ref.py     # Exports lazy-loaded reference shards to web/data/ref/
├── web/                      # Web Edition + Mobile/Tablet Metro PWA (Cloudflare Pages)
│   ├── index.html            # Desktop classic shell & Mobile/Tablet Metro shell
│   ├── css/theme.css         # Desktop, Tablet & Mobile Light/Dark themes
│   ├── js/                   # Web Worker engine, highlighter, reference, settings, local-store, share-image, UI
│   ├── data/                 # KJV.txt, xrefs.bin, ref/ lexicons, prayers.json (76 KJV prayers), & carols.json (108)
│   ├── icons/                # PWA icons + favicon.ico
│   ├── manifest.webmanifest  # Installable PWA manifest
│   ├── sw.js                 # Offline-first Service Worker
│   └── _headers              # Cloudflare Pages CSP & cache headers
├── BUILDING.md               # Build and test instructions
└── CHANGELOG.md              # Project history and changes
```

---

## Web Edition (Cloudflare Pages)

The `web/` directory contains a complete, zero-database, retro-modern Windows-desktop-style web edition of **KJV Truth** with full feature parity:
- **Near-native speed (~15 ms average search):** Runs the exact same tokenizer, inverted index, IDF verse similarity, shared-phrase detector, bidirectional cross-references, and Number 3 & 7 engine inside a `TypedArray` **Web Worker** (`web/js/engine.worker.js`).
- **Verified 100% accuracy:** `node tests/verify_web_engine.js` verifies **40 checks, 0 mismatches** against the Free Pascal engine.
- **Primary Reference Library & Resources (Desktop, Tablet & Mobile):** Accessible via the Desktop **Resources** menu/modal (`#resourcesModal`) and the Mobile/Tablet **Resources** hub, completely lazy-loaded and offline-cached:
  - **Strong's Exhaustive Concordance (1890)** (`14,197` Hebrew, Aramaic & Greek entries + verse-by-verse interlinear word tags).
  - **Noah Webster's 1828 Dictionary** (`71,254` verbatim entries / `61,200` headwords with archaic KJV spelling fallbacks).
  - **First Mentions & Easton's 1897 Bible Dictionary** (`30,240` canonical first-occurrence entries).
  - **Prayers of the King James Bible** (`76` recorded biblical prayers / `356` verbatim Pure Cambridge KJV verses across 7 categories: Prayers of Jesus, Apostles & Church, Women of Faith, Psalms, Patriarchs & Kings, Prophets, and Humble Cries — with sync-ready **Save** (`★ Saved`), multi-verse **Share**, two-line category breadcrumbs, contextual mobile Metro bottom bar, and one-tap **Read in Bible** and **Study in Strong's** links).
  - **Traditional Christmas Carols** (`108` verbatim pre-1929 public-domain carols) and **Shared Verses** history.
- **Deploy to Cloudflare Pages:** Connect this repository in Cloudflare Pages, leave **Build command** blank, and set **Build output directory** to `web`. Cloudflare Pages automatically deploys `functions/v/[[path]].js` from the repository root.
- **Dynamic Verse Share Links (Cloudflare Pages Function):** Copied verse share links use `https://kjvtruth.org/v/<book>/<chapter>/<verse>?s=XX`. Because social/messaging crawlers strip URL `#` fragments, `functions/v/[[path]].js` intercepts `/v/...` at the Cloudflare edge, validates the verse against `/data/KJV.txt` and the `?s=XX` token against the pre-approved share-photo allowlist, returns dynamic Open Graph tags (`og:title`, verbatim `og:description`, and the matching `og:image` photo instead of the root `og-share.jpg`), and redirects browsers straight into `/#/<book>/<chapter>/<verse>?s=XX`. See [docs/SHARE_LINKS.md](docs/SHARE_LINKS.md) for full details and maintenance notes.
- **Run locally:** Serve `web/` with any static server (e.g., `npx serve web` or `python -m http.server --directory web 8080`), or run `npx wrangler pages dev web` to also execute the `/v/...` Cloudflare Pages Function locally.

---

## Quick Start

1. Open `KJVTruth.lpi` in **Lazarus** (4.x / FPC 3.2.2+) and press **F9** (Run), or build from the command line with `lazbuild KJVTruth.lpi`.
2. Ensure `KJV.txt` and `cross_references.txt` are in the same folder as `KJVTruth.exe`.
3. See [BUILDING.md](BUILDING.md) for detailed build, test, and accuracy-verification instructions.

---

## Accuracy Verification

Every count is verified two ways:
1. **Internal Consistency (`tests\KJVTruthTests.exe`):** 137 automated checks confirming that book totals, chapter totals, testament totals, possessive splits, highlighted span counts, Number 3 & 7 arithmetic, and PDF report generation are exact.
2. **Independent Recount (`tests\verify_counts.ps1`):** Recounts 35 case-insensitive words, case-sensitive words, hyphenated words, and multi-word phrases directly against `KJV.txt` using PowerShell/.NET regular expressions and verifies **0 mismatches**.

See [docs/BUILD_LOG.txt](docs/BUILD_LOG.txt) for the full build and test transcript.

---

## Data Attributions

- **Bible Text:** *King James Bible: Pure Cambridge Edition*, courtesy of [www.BibleProtector.com](https://www.BibleProtector.com), & KJV Strong's USFX ([eBible.org](https://ebible.org/)).
- **Reference Lexicons:** Strong's Exhaustive Concordance (1890, Open Scriptures CC-BY-SA), Noah Webster's 1828 Dictionary (Public Domain), and Easton's 1897 Bible Dictionary (CCEL, Public Domain).
- **Cross-References:** [OpenBible.info](https://www.openbible.info/labs/cross-references/) (CC-BY).
