# Changelog

All notable changes to **KJV Truth** by Elmer Twilley Jr. (Twilight Surfers Development).

## [2.6.4] - 2026-12-11

### Added & Improved
- **Contextual Metro Bottom Bar for Prayers (`web/index.html`, `web/js/app.js`, `web/css/theme.css`):** Extended `#metroAppBar` (`<= 900px`) with a contextual **Prayer Reader** mode (`prev`, `next`, `save`/`saved`, `share`, `bible`, `strong's`) matching the flat 66px Windows Phone Metro style and accent top border, hiding duplicate bottom action rows on mobile while adding matching **Save** and **Share Prayer** controls to the Desktop `#resourcesModal`. Fixed a `z-index` layering overlap so `.start-bg` never covers `#metroAppBar`.
- **Saved Prayers & Multi-Verse Prayer Sharing (`web/js/local-store.js`, `web/js/app.js`, `web/index.html`):** Added sync-ready `savedPrayers` persistence (timestamps, tombstones, JSON export/import merge), a **`★ Saved (N)`** category filter chip with starred list rows, and full multi-verse prayer sharing via `navigator.share` (with clipboard fallback and `/v/<book>/<chapter>/<verse>` link).
- **Two-Line Category Breadcrumbs & Smart Return Navigation (`web/index.html`, `web/js/app.js`, `web/js/reference.js`, `web/css/theme.css`):** Added two-line `.hub-subbar` breadcrumbs (`prayers of the bible` / `Women of Faith (7)` or `Saved (N)` + `all` reset button in the list; `← Women of Faith` and `N of M • Reference` in the reader). Updated the `resources` pivot to resume your open prayer/subpage on first tap and return to the Resources Hub on a second tap, and added a **`← prayer`** back button when opening Strong's from a prayer.
- **iPhone Standalone PWA ("Add to Home Screen") Hardening (`web/index.html`, `web/js/boot-theme.js`, `web/js/app.js`, `web/css/theme.css`):** Added `viewport-fit=cover`, switched `apple-mobile-web-app-status-bar-style` to `default`, synced `<meta name="theme-color">` dynamically to `#FFFFFF` (Light) / `#000000` (Dark) pre-paint and on toggle, wired `--sat`/`--sab`/`--sal`/`--sar` safe-area tokens across portrait and landscape (`641px–900px`) layouts with `overscroll-behavior: none`, and raised mobile search/modal inputs to `16px` to eliminate iOS Safari auto-zoom.

### Security & Abuse Hardening
- **Edge Share-Link Function (`functions/v/[[path]].js`, `docs/SHARE_LINKS.md`):** Unified request routing under `onRequest` (`GET`/`HEAD` 200, `405 Method Not Allowed` with `Allow: GET, HEAD` for other methods), guarded `decodeURIComponent` against `URIError` 500 crashes, enforced strict canonical positive integers (`/^[1-9]\d{0,2}$/`) and length limits to prevent CDN cache pollution, locked legacy `?font=` to the 9 allowlisted `SHARE_FONT_IDS`, and added full security headers (`Permissions-Policy`, CSP, `Cache-Control: no-store`) to `302`/`405` responses.
- **Anti-ReDoS, Query Bounds, Prototype-Pollution & Static Hygiene (`web/js/highlighter.js`, `web/js/engine.worker.js`, `web/js/local-store.js`, `web/js/app.js`, `web/sw.js`, `web/_headers`, `scripts/build_data.ps1`):** Replaced RegExp wildcard matching with a linear-time `O(m + n)` two-pointer glob matcher in both `highlighter.js` and `engine.worker.js`; bounded search queries (`300` chars / `24` terms); blocked `__proto__`/`constructor`/`prototype` keys and capped imported sync collections in `local-store.js`; added a `2 MB` settings import cap and safe `decodeURIComponent` hash parsing in `app.js`; hardened the offline `/v/` Service Worker redirect; added explicit `/data/prayers.json` and `/data/carols.json` cache headers; and moved `web/build_data.ps1` out of the public web root into `scripts/build_data.ps1` (`?v=264` / `kjvtruth-shell-v264`).

## [2.6.3] - 2026-12-10

### Added
- **Prayers of the King James Bible (`scripts/build_prayers.py`, `web/data/prayers.json`, `web/index.html`, `web/js/app.js`, `web/css/theme.css`, `web/sw.js`):** Added a deterministic, 100% Pure Cambridge KJV biblical prayer library containing **76 recorded prayers (356 unaltered verses)** extracted verbatim from `web/data/KJV.txt` (SHA-256 verified, zero edits or added doctrine) across 7 categories: **Prayers of Jesus (9)**, **Apostles & Church (16)**, **Women of Faith (7)**, **Psalms (8)**, **Patriarchs & Kings (19)**, **Prophets (9)**, and **Humble Cries (8)**.
- **Mobile, Tablet & Desktop Integration:** Added a live **Prayers of the Bible** tile to the Mobile/Tablet Resources Hub (`Resources available: 7`, maintaining 100% flush 2-column phone and 4-column tablet grids with zero orphan cells) and a **Bible Prayers** tab & menu item in the Desktop `#resourcesModal`. Includes live keyword/theme/speaker search, category filter chips, full KJV prayer reader, **Copy Prayer**, and one-tap **Read in Bible** and **Study in Strong's** cross-links, cached automatically for offline use.

## [2.6.2] - 2026-12-10

### Improved
- **Main Toolbar Sizing (`web/css/theme.css`):** Gently enlarged desktop `.menubar` (`32px → 36px`) and `#panelTop` search/navigation toolbar controls (`28px → 34px`, `13.5–14px` text) as well as the mobile `#metroAppBar` bottom toolbar (`58px → 66px`, `24px` icons, `12px` labels) and reader header chapter chevrons (`16px` desktop / `18px` mobile), while preserving desktop `#readerBody` height (`312px`) and modal button sizing.
- **Save Star Icon & Alignment (`web/index.html`, `web/js/app.js`, `web/css/theme.css`):** Replaced the small text `☆`/`★` glyph in `#btnSaveVerse` with a larger crisp inline SVG star (`18px` desktop / `20px` mobile, filled when saved) vertically centered (`0px` midline offset) alongside its `Save`/`Saved` label.
- **Sliding Pivot Menu Scroll Guard (`web/css/theme.css`):** Adjusted `.metro-pivots` right padding from `92vw` to `calc(100vw - 68px)` without altering the fade gradients, mask, blur, font, shape, or style, preventing the menu from scrolling past the last 2–3 visible/faded characters of `resources` across all phone widths.

## [2.6.1] - 2026-12-08

### Added & Improved
- **Desktop Resources Modal & Lexicon Access (`web/index.html`, `web/js/app.js`, `web/css/theme.css`, `web/js/reference.js`):** Added a top-level **Resources** menu in `#menubar` (`Strong's 1890`, `Webster 1828`, `First Mentions`, `Christmas Carols`, `Shared Verses`) opening `#resourcesModal` styled to match Settings, About, and Saved Verses (`#desktopResTabs`, full light/dark theme tokens, Escape/backdrop close, and smart detail-pane back navigation). Also enabled the **Lexicon** button inside the desktop Verse Action Drawer for one-click Strong's study on any verse.
- **3-Tier Responsive Tablet Layout (`641px–900px`, `web/css/theme.css`):** Added a dedicated tablet tier with a full-fit single-row 9-tab pivot strip (all pivots including `resources` visible with zero blur/mask clipping), flush 4-column Metro Start (`2+2`, `1+1+1+1`, `1+1+1+1`) and Resources (`2+1+1`, `2+1+1`, `2+2`) tile grids, and centered study-column reading widths with edge-flush scrollbars.
- **Desktop Reader Height & Centered Verse Scroll (`web/js/settings.js`, `web/js/app.js`):** Raised default `readerHeight` from `230px` to `340px` (auto-upgrading legacy untouched `230px` heights on tall desktop viewports so `#readerBody` expands from `204px` to `312px` at `1440×900`) and switched `renderReader()` scroll alignment to `block: 'center'` so linked verses land centered instead of pinned at the bottom edge.
- **Reference Search & Flexible Reference Parsing (`web/js/engine.worker.js`, `web/js/app.js`):** Added `parseReferenceParts()` so Go to Verse and Search parse space-separated references like `"john 3 16"` as `John 3:16` (and `"1 cor 13 4"` as `1 Corinthians 13:4`), and added `executeReferenceSearch()` so searching `"3:16"` returns all matching `chapter:verse` references across the active scope (e.g., all 49 `3:16` verses Bible-wide).

### Fixed
- **Reader Font Size Clamping & Mobile/Tablet Support (`web/js/boot-theme.js`, `web/js/app.js`, `web/css/theme.css`):** Clamped `fontSize` to `11–28px` pre-paint, on Settings save, and in `applyTheme()` (preventing invalid entries like `999` from blanking the reader across reloads), and replaced the hard-coded `16px` mobile/tablet `.reader-body` font size with `var(--reader-font, 16px)`.
- **Invalid Hash Verse Links (`web/js/app.js`):** Replaced silent ignoring of invalid hash URLs (e.g., `#/john/99/1`, `#/genesis/1/999`) on both boot and `hashchange` with a clear `Verse Not Found` modal citing the book's valid chapter or verse count, updating `#statusMain`, and restoring the active verse hash.
- **Carols Bottom Button Clearance (`web/css/theme.css`):** Increased bottom clearance under `.carol-reader-actions` (`Prev / Copy Carol / Next`) and `.hub-subpage-body` so action buttons never touch the bottom viewport edge on mobile.

## [2.6.0] - 2026-12-07

### Added (Historical Reference Pipeline & Mobile Study Wiring)
- **Deterministic Historical Reference Pipeline (`scripts/fetch_sources.py`, `scripts/build_db.py`, `scripts/export_web_ref.py`, `tests/test_integrity.py`):** Added a pure-Python reproducible ingestion pipeline and `pytest` integrity suite (16/16 checks) unifying four verified public-domain / open-licensed datasets with zero LLM-generated text and zero alterations: KJV + Strong's USFX XML (`31,102` verses, `349,308` Strong's tags), Strong's 1890/1894 Hebrew (`8,021`), Aramaic (`653`) & Greek (`5,523`) lexicons (`openscriptures/strongs`), Noah Webster's 1828 Dictionary (`71,254` entries / `61,200` headwords), and the canonical First Mentions index (`30,240` rows) cross-linked to Easton's 1897 Bible Dictionary (`3,962` entries, CCEL). Outputs `build/biblical_reference.db`, `build/json/` + `LICENSE.md`, and compact lazy-loaded shards in `web/data/ref/`.
- **Mobile Strong's Concordance, Webster's 1828 & First Mentions (`web/js/reference.js`, `web/js/app.js`, `web/index.html`, `web/css/theme.css`, `web/sw.js`):** Wired all three reference tools into the mobile Resources Hub (`Resources available: 6`, flush 2-column Metro grid) with lazy-loaded offline-cached sub-pages, A–Z dictionary sharding, archaic KJV spelling fallbacks, Easton 1897 summaries, and one-tap jump-to-verse cross-links. Added a **`Lexicon`** button to the mobile Verse Action Drawer and a **Strong's Interlinear & Webster 1828** bar in the mobile `words` pivot for instant per-word Hebrew/Aramaic/Greek & 1828 study on any verse.
- **About Page Statement (`web/index.html`):** Added the grounding statement on keeping KJV Truth anchored in primary objective reference tools (Noah Webster's 1828 Dictionary, Strong's Exhaustive Concordance, and the First Mentions index) alongside full source & CC-BY-SA / Public Domain attributions.

## [2.5.4] - 2026-12-05

### Fixed
- **Mobile Compare & Counts Tab Badge Alignment (`web/css/theme.css`, `web/index.html`):** Vertically centered count badges in `#resultTabs .tab` and `#statsTabs .tab` on mobile when tab labels wrap to two lines (`align-items: center` + `align-self: center`).

## [2.5.3] - 2026-12-05

### Fixed
- **Unified Modal Footer Alignment, Gaps & Mobile Tap Targets (`web/css/theme.css`, `web/index.html`):** Standardized `.modal-footer` (`8px` gaps via `.modal-actions`, `44px` mobile tap targets, uniform `65px` mobile / `49px` desktop footers), clean two-row narrow-phone wrapping on Verse Image (`360px`/`320px`), non-clipping Settings tabs, and centered `44px`/`36px` in-card action buttons across Carol Reader, Shared Verses, Saved/Highlights, and About Integrity.

## [2.5.2] - 2026-12-05

### Fixed
- **Mobile Compare Verse Sync (`web/js/app.js`, `web/sw.js`, `web/index.html`):** Fixed a mobile-only scroll-follow desynchronization (`curVerse` vs `curDetail.verseIndex`) where scrolling in the mobile Reader updated the active verse and header reference immediately, but switching to `compare` (or `words`/`counts`/`numbers`/`start`) cancelled the 300 ms debounce timer (`pivot === 'read'` guard) and tapping the scroll-followed active verse skipped `selectVerse()` (`vIdx !== curVerse` check), leaving the verse action drawer and Compare results permanently stuck on the previous verse. Added `ensureCurrentVerseSynced()` across all pivot switches, `openVerseShareDrawerForVerse()`, `openCompareForCurrentVerse()`, share/copy/save/PDF actions, and `onXRefsReady()`, muted scroll-follow during explicit verse taps, and awaited `selectVerse()` before switching from a Compare result back to `read`. The comparison engine algorithm (`engine.worker.js`) is completely unchanged.

## [2.5.1] - 2026-12-05

### Fixed
- **Dynamic Open Graph Previews for Copied Verse Share Links (`functions/v/[[path]].js`, `web/js/app.js`, `web/sw.js`):** Switched copied verse share URLs from hash-only `#/book/ch/v?s=XX` (whose `#` fragment is stripped by SMS/WhatsApp/Facebook/X/Discord link-preview crawlers, causing the homepage `og-share.jpg` to appear) to clean crawlable `/v/<book>/<chapter>/<verse>?s=XX` links powered by a Cloudflare Pages Function. On the Cloudflare edge, `functions/v/[[path]].js` validates the verse against immutable `/data/KJV.txt` and decodes `?s=XX` strictly against the 12 pre-approved share photos, returning dynamic `og:title`, verbatim KJV `og:description`, and the matching selected `og:image`, while immediately routing human visitors into `/#/<book>/<chapter>/<verse>?s=XX` (with offline Service Worker fallback in `web/sw.js` and full backward compatibility for existing `#/...` links).
- **Documentation (`docs/SHARE_LINKS.md`, `README.md`):** Documented the Cloudflare Pages Function `/v/...` share-link architecture, allowlist security model, offline Service Worker fallback, and `SHARE_PHOTOS` sync notes.

## [2.5.0] - 2026-12-05

### Added (Mobile Shell)
- **Mobile Resources Hub (`web/index.html`, `web/js/app.js`, `web/css/theme.css`):** Added a new `resources` pivot and a live photo **Resources** tile on the mobile Start Screen (`<= 900px` only; desktop classic shell unchanged). Tapping **Resources** opens the new Metro Hub sub-page layout (matching the Start tile grid & photo backdrop without Verse of the Day, topped by a live status strip showing `Resources available: 3`, carol count, shared-verse count, and upcoming module count).
- **Relocated "Soon" Tiles Inside Resources (`web/index.html`, `web/js/app.js`):** Moved the two upcoming ecosystem tiles (**Bible Studies** and **Language Lessons**) off the Start Screen and into the Resources Hub grid, leaving both grids flush with zero orphan half-rows.
- **Shared Verses Sub-Page & Sync-Ready History (`web/js/local-store.js`, `web/js/app.js`, `web/index.html`):** Added automatic local-first logging of shared verses (reference, quote, timestamp, share count, and `?s=XX` share style code) whenever a verse or verse image is shared, copied, or downloaded, plus a dedicated **Shared Verses** app-shortcut page inside Resources with one-tap **Read**, **Share** (restoring the exact saved background/font style), **Copy Link**, and **Remove / Clear All**.
- **Traditional Christmas Carols Collection & Open-Source Dataset (`web/data/carols.json`, `scripts/build_carols.py`, `web/js/app.js`):** Compiled 108 unique, verbatim, scan-backed pre-1929 public-domain Christmas carols and hymns from two Distributed-Proofreaders Project Gutenberg editions — *Christmas Carols: Old English Carols for Christmas and Other Festivals* (Macmillan, 1922, PG #72492; 27 carols) and *88 Favourite Carols and Hymns for Christmas* (William Walker & Sons, PG #59263; 81 unique hymns/carols) — cleanly deduplicating 5 cross-edition overlaps and 2 internal print duplicates with full cross-citations and SHA-256 source checksums. Includes lazy-loaded offline-cached browsing, live title/lyric search, source filter chips, full stanza reader, and Copy Carol.

### Fixed
- **Clipboard Fallback (`web/js/app.js`):** Wrapped `navigator.clipboard.writeText()` inside `copyTextSafe()` with a graceful fallback to hidden-textarea copy when Clipboard API permissions are restricted, ensuring copy and share-history logging always succeed.

## [2.4.5] - 2026-12-03

### Security & Improved
- **Compact Opaque Share URLs (`web/js/share-image.js`, `web/js/app.js`):** Replaced verbose `?img=...&font=...&scrim=...&size=...` share links with a compact 2-character opaque base-36 token (`?s=XX`, e.g. `https://kjvtruth.org/#/john/3/16?s=em`) decoded strictly through pre-approved preset allowlists (with room to grow up to 24 share backgrounds without breaking links) while preserving 100% backward compatibility with all previously shared `?img=...` URLs.
- **Strict Hex Color Validation (`web/js/highlighter.js`, `web/js/app.js`, `web/js/settings.js`):** Added `sanitizeHexColor()` (`/^#[0-9a-f]{6}$/i`, fallback `#B00020`) and enforced it before injecting custom highlight rule colors into inline `style="..."` attributes in both verse highlighting and the Settings rule list.
- **Complete HTML Escaping (`web/js/highlighter.js`):** Updated `escapeHtml()` to coerce non-string values safely and escape single quotes (`'` → `&#39;`) alongside `&`, `<`, `>`, and `"`.
- **Settings Load & JSON Import Sanitization (`web/js/settings.js`, `web/js/app.js`):** Added `sanitizeSettings()` and `sanitizeHighlightRules()` to validate structure, hex colors, allowlisted enums (`mode`, `scope`, `metroAccent`, `shellBackdrop`, tabs), and clamped numeric bounds (`fontSize`, `maxDisplay`, layout dimensions) whenever loading from `localStorage` or importing `.json` settings files.

## [2.4.4] - 2026-12-03

### Fixed
- **Pure-White Light-Mode Pivot Edge Blend (`web/css/theme.css`, `web/index.html`, `web/sw.js`):** Replaced the cool-gray gradient stops on `.metro-pivots-wrap::before` and `::after` in Light Mode with pure white (`rgba(255, 255, 255, ...)`) so scrolled pivot text blurs and dissolves seamlessly into the crisp white header background with zero visible gray shading (Dark Mode continues blending cleanly into pure black).

## [2.4.3] - 2026-12-03

### Improved
- **Mobile Scroll-Follow Active Verse Highlight (`web/js/app.js`):** On mobile (`<= 900px` in the `read` pivot only), as the currently selected verse scrolls out of view, the `.active` verse highlight travels automatically to the next visible verse (updating the header reference, Save star, and study tabs in the background without opening the share bar or changing tap behavior; desktop scroll untouched).
- **Verse Share Bar: 7-Second Timer, `stick` Pin Checkbox & Cleaner Metro Dots (`web/js/app.js`, `web/css/theme.css`):** Extended auto-dismiss from `5s` to `7s` (`7s → 6s → ... → 1s`), added a small `stick` checkbox to pin the share bar open indefinitely (pausing auto-close and calming the dots until unchecked or closed), and removed the redundant shrinking countdown bar so only the indeterminate Windows Phone chasing-dot bar animates.

## [2.4.2] - 2026-12-03

### Improved
- **Symmetrical Mobile Pivot Scroller Edge Fade & Blur (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Wrapped `#metroPivots` in `.metro-pivots-wrap` (mobile `<= 900px` only) with matching feathered `backdrop-filter: blur(3.5px)`, slightly darkened edge veils, and a dual-sided alpha mask on **both** the left and right openings so scrolled pivot text melts smoothly into both sides in Light and Dark modes.
- **Vertically Centered Share-Image Branding (`web/js/share-image.js`):** Centered the `KJVTRUTH` wordmark + `kjvtruth.org` sub-label vertically between the bottom of each verse's reference block and the bottom architectural frame line (with safe clamping for very long verses), giving every share image a balanced, verse-tailored composition.

## [2.4.1] - 2026-12-02

### Fixed
- **Eliminated Duplicate Share URL on Native Share (`web/js/app.js`, `web/index.html`, `web/sw.js`):** Removed the redundant `url: shareUrl` field when sharing an image file with `text: "${shareText}\n${shareUrl}"` in `performNativeShare()`, preventing Android, iOS, and Windows share sheets from printing the shareable link twice in both **Share Verse** and **Share Image**.

## [2.4.0] - 2026-12-02

### Added
- **Sync-Ready Local-First Store (`web/js/local-store.js`, `web/js/app.js`):** Added a deterministic local-first storage layer (`kjvtruth_sync_store_v1`) that auto-migrates existing `savedVerses`, `chaptersRead`, and reading position with zero data loss, tracks per-record `updatedAt` timestamps + delete tombstones, and provides `exportSyncSnapshot()` / `mergeSyncSnapshot()` ready for two-way Cloudflare D1 sync (also included in JSON settings backup/restore).
- **Per-Verse Color Highlights (`web/js/app.js`, `web/css/theme.css`, `web/index.html`):** Added 5 Light/Dark theme-tuned Metro verse highlight colors (`Gold`, `Mint`, `Sky`, `Rose`, `Violet`) + `clear` directly inside the verse action drawer, plus a dedicated **Highlights** tab alongside **Saved Verses** inside the Saved Verses, Highlights & Journey modal.
- **Installable Offline-First PWA (`web/manifest.webmanifest`, `web/sw.js`, `web/icons/pwa-*.png`, `web/_headers`, `web/index.html`):** Added Metro Cobalt PWA icons (`192×192`, `512×512`, and `512×512` maskable), `manifest.webmanifest`, install triggers (`beforeinstallprompt`), online/offline status feedback, and a CSP-safe Service Worker (`web/sw.js`) that caches immutable Bible data (`KJV.txt`, `xrefs.bin`, fonts, images) separately from the app shell and bypasses `/api/*` for upcoming auth & sync endpoints.

## [2.3.10] - 2026-12-02

### Fixed
- **Suppressed Phantom Desktop Tab Bar Scrollbars (`web/css/theme.css`, `web/index.html`):** Fixed the tiny 1px non-scrolling scrollbar that appeared on desktop `.tabbar` strips (`#resultTabs`, `#statsTabs`, `#settingsTabs`) caused by `.tab.active { top: 1px; }` protruding into an `overflow-x: auto` container. Replaced the bottom border with an inset hairline (`box-shadow: inset 0 -1px 0 var(--border)`), kept `.tab.active` flush inside the tab bar (`top: 0`, `scrollHeight === clientHeight`), and suppressed scrollbars (`overflow-y: hidden; scrollbar-width: none; ::-webkit-scrollbar { display: none; }`).

## [2.3.9] - 2026-12-01

### Improved
- **Unified Windows 8 / 8.1 Modern UI (Metro / Segoe MDL2) Desktop Icon Set (`web/index.html`, `web/js/app.js`, `web/css/theme.css`):** Replaced all legacy desktop raster PNG icons (`menu-brand`, `#bibleTree` root/book/chapter/verse/selected/hit icons and twisties, `#resultTabs`, `#statsTabs`, and reader chapter-navigation triangles) with the unified flat geometric monochrome SVG icon language from the Windows 8.1 / Windows Phone 8.1 era. Every desktop icon now adapts dynamically to Light/Dark mode and all 8 Metro accents while eliminating legacy PNG icon requests on desktop boot.

## [2.3.8] - 2026-12-01

### Improved & Fixed
- **Live 5-Second Countdown & Metro Chasing-Dot Progress Bar on Verse Share Drawer (`web/js/app.js`, `web/css/theme.css`):** Updated `#verseShareDrawer` to tick down live (`5s → 4s → 3s → 2s → 1s`) with thin Metro tabular numerals (`.verse-drawer-sec`), and replaced the plain flat timer bar with a Windows Phone 5-dot chasing Metro progress bar paired with a subtle 5-second countdown underlay (with reduced-motion fallback).
- **Bottom Mobile Toolbar `theme` Button (`web/index.html`, `web/js/app.js`):** Wired `#metroAppBar`'s `theme` button (`data-maction="openTheme"`) to open the full **Metro Theme & Backdrop** settings modal (`#themeModal`) instead of only toggling Dark/Light mode, and updated its icon to a flat 2×2 Metro tile glyph so it is distinct from `settings`.

## [2.3.7] - 2026-12-01

### Improved & Fixed
- **Faster, Bulletproof Desktop & Mobile Web Boot (`web/index.html`, `web/js/app.js`, `web/js/engine.worker.js`, `web/js/pdf-export.js`):**
  - Preloaded `data/KJV.txt` in `<head>` (consumed once on the main thread and transferred zero-copy into the Web Worker) and `<link rel="modulepreload">` for core JS modules, eliminating the 5-hop startup waterfall.
  - Pre-allocated TypedArrays in `KJVEngine.loadBibleText()` (~20% faster Bible parse/index) and moved `data/xrefs.bin` (2.69 MB) to non-blocking background loading with an `xrefsReady` event that updates Cross-References automatically.
  - Switched to a two-phase initial paint that renders the Bible tree and active chapter and dismisses `#bootSplash` immediately, then fills in Compare, Words, Numbers, and Counts behind it; lazy-loaded `pdf-export.js` and `share-image.js` on demand; skipped hidden mobile Start Screen tile images on desktop (`> 900px`).
  - Added `worker.onerror` / `worker.onmessageerror` handlers, `import.meta.url`-relative `?v=237` worker resolution, and full `try/catch` boot error recovery with a Reload button so the shell never hangs silently.
- **Mobile Compare & Counts Tab Wrapping (`web/css/theme.css`):** Fixed `#resultTabs` and `#statsTabs` overflow on narrow phones (`360px`, `390px`, `430px`) by wrapping labels cleanly to 2 lines with equal stretched tab heights (`44px`), flat zero-radius borders, and transparent weight-300 badges riding on line 2 (`scrollWidth <= clientWidth` across all tabs in light & dark modes).
- **Flat Windows Phone Metro Numerals (`web/css/theme.css`):** Standardized mobile numeral displays to thin Segoe UI Light (`weight 300`), left-aligned, flat with lowercase labels and accent reserved for emphasis — covering `.badge` everywhere (no rounded pills/chips), `.m-tile-stat` (`300`), `.reader-header`, `.vnum` (`21px/300`), `.picker-chap-btn` (flat hairline cells with `>= 44px` hit targets), Bible tree chapter/verse numerals, `.summary-pre` (Segoe UI Light with `pre-line`), and mobile `.data-table` numeric cells & wrapped lowercase headers so all Counts columns fit cleanly without horizontal swiping.

## [2.3.6] - 2026-12-01

### Added & Fixed
- **Zero-Flash Pre-Paint Theme Boot & Windows Phone Metro Splash (`web/js/boot-theme.js`, `web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Added a synchronous CSP-safe pre-paint script (`js/boot-theme.js`) that applies saved Dark/Light mode and Metro accent tokens to `<html>` before first paint, paired with a themed Windows Phone 5-dot chasing progress splash (`#bootSplash`) and subtle reader skeleton placeholders that fade cleanly once the KJV engine finishes loading.
- **Modal-Only About & Equalized Tabs (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Removed the in-workspace `#paneAbout` section and extra `about` pivot so About + Text Integrity lives strictly in `#aboutModal` behind links (Desktop `Help → About KJV Truth`, Mobile Start footer, `about` tile, and Settings), and styled `Overview` / `Text Integrity` in an exact 50/50 equal-size grid (`166×44px` on mobile, `273×36px` on desktop).
- **Asset Cache-Busting (`web/index.html`, `web/_headers`):** Added `?v=236` query versions to `theme.css`, `boot-theme.js`, and `app.js` and aligned `/css/*` and `/js/*` cache headers (`max-age=300, must-revalidate`) so fresh HTML never collides with stale CSS/JS in browser caches.

## [2.3.5] - 2026-12-01

### Fixed
- **Mobile Modal Bottom Clearance Above `#metroAppBar` (`web/css/theme.css`, `web/js/app.js`):** Tracked the live visible `#metroAppBar` height (including `safe-area-inset-bottom`) in `--metro-appbar-h` (`0px` when hidden on `Start`) and subtracted it from mobile `.modal-backdrop` and `.modal` `max-height`, so `#aboutModal` (and all other mobile dialogs) stay cleanly above `prev`/`next` with internal body scrolling.
- **44×44px About Modal Tap Targets & Dismiss Controls (`web/css/theme.css`, `web/js/app.js`):** Enlarged `#btnCloseAbout` (and mobile `.modal-close`) to `44×44px` and `#btnAboutOk` to `64×44px`, and enabled `Escape` key and backdrop tap dismissal on `#aboutModal`.
- **Counts Summary "Psalms" (`web/js/engine.worker.js`):** Normalized book #19 in `bookRows` to **`Psalms`**, so Counts summary (`Most in one book : ... (Psalms)`), Counts by book, and PDF reports all match the Bible tree and book picker while keeping verse/chapter citations singular (`Psalm 23:1`).

## [2.3.4] - 2026-12-01

### Added
- **About Pivot Tab, Text Integrity & Source Transparency, and Metro Start Footer (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):**
  - Added an **`about`** pivot at the end of `#metroPivots` (`#paneAbout`, mobile-only `<= 900px`) and upgraded `#aboutModal` (desktop `Help → About KJV Truth` & Settings) with **Overview** and **Text Integrity** tabs.
  - Published the verbatim **Pure Cambridge Edition** source integrity statement (`data/KJV.txt`, `4,606,957` bytes, `SHA-256: fe59fc0c2e6452cfeec033fe9a177d8fa1633841e12d2417a203201c34775f75`) with one-click **Copy SHA-256**, direct link to inspect raw `data/KJV.txt`, and transparent notes on `Psalm`/`Psalms` and `[bracketed]` supplied words.
  - Added a clean themed **Metro Start Screen footer** (`about · text integrity & source`) linking directly to each tab.

## [2.3.3] - 2026-12-01

### Fixed
- **Mobile Bible Tree Touch Targets (`web/css/theme.css`):** Increased mobile `.tree-node` height to `min-height: 46px` (`47px` root, `46px` book/chapter/verse rows) so every tree row comfortably exceeds the `44px` minimum thumb target without affecting desktop tree density.
- **Book Title "Psalms" (`web/js/app.js`):** Added `bookDisplayName()` so book lists (Bible Tree, Quick Book Picker, and Counts by Book) display **Psalms** instead of `"Psalm"` (inherited from singular `Psalm 1:1` verse lines in `KJV.txt`), while keeping individual verse and chapter references (`Psalm 23:1`, `Psalm 23`) and saved verses/URLs 100% compatible.

## [2.3.2] - 2026-12-01

### Improved
- **Mobile-Only Windows Phone Metro Bible Tree Icons (`web/js/app.js`, `web/css/theme.css`):** Replaced the legacy Windows PNG icons and triangle twisties in `#bibleTree` on mobile (`<= 900px`) with crisp, flat geometric Metro monochrome SVG icons and rotating thin chevrons (`bible` accent square badge, `book` accent outline/filled active square, `chapter` page glyph, `verse` line glyph, `selected` chevron on accent bar, and `first-hit` star). Every icon dynamically follows all 8 Metro accents + Light/Dark mode via CSS tokens (`0` hardcoded colors) while desktop (`> 900px`) keeps the classic Windows/Lazarus PNG icons untouched.

## [2.3.1] - 2026-12-01

### Fixed
- **Mobile Verse Share Bar Bottom Clearance (`web/js/app.js`, `web/css/theme.css`):** Computed the true visible reader bottom against `#metroAppBar` (never `window.innerHeight`) with `safe-area-inset-bottom` clearance, frame-synced scrolling as `#verseShareDrawer` expands `0 → 128px`, and an automatic above-verse fallback (`.verse-share-drawer-above`) when there is insufficient room below — fixing the `~37px` overlap on bottom verses like John 3:36 and Revelation 22:21.
- **Tap & Long-Press Opening, Close Button, and Accidental-Hit Guard (`web/js/app.js`, `web/css/theme.css`):** Plain tap now selects a verse and opens `#verseShareDrawer` (with tap-toggle on the active verse and `450ms` long-press preserved); added an explicit themed close (`×`) button (`#btnVerseDrawerClose`) on the bar; added scroll-anchor stabilization, a `320ms` slide-open `.ready` pointer guard, and `pointerdown`-origin matching so pressing the next verse never accidentally triggers **Share Image**.

## [2.3.0] - 2026-12-01

### Added
- **Long-Press Verse Share Drawer (`web/css/theme.css`, `web/js/app.js`):** Long-pressing any verse in the Bible reader animates and fades open a full screen-width, `128px`-tall themed Share Bar directly beneath the active verse with **Share Verse**, **Share Image**, and **Compare** buttons, auto-scrolling into view above the bottom bar. If no action is chosen within 5 seconds, the drawer animates/fades back closed while keeping the verse selected so long-pressing again reveals it once more.
- **12 Exclusive Share Images (`web/img/share/*.jpg`, `web/js/share-image.js`, `web/js/tiles.js`):** Generated 12 brand-new serene non-religious nature photographs reserved exclusively for verse sharing (`autumn-river`, `lavender-valley`, `coastal-cliffs`, `winter-pines`, `emerald-falls`, `aurora-sky`, `redwood-mist`, `canyon-sunset`, `tranquil-pond`, `highland-hills`, `coastal-bay`, `twilight-dusk`), keeping the original 12 `web/img/tiles/*.jpg` photos strictly for the app UI, with full 12-photo rotation across both sets.
- **Themed Share Verse & Create / Share Verse Image Modals (`web/index.html`, `web/js/share-image.js`, `web/js/app.js`, `web/fonts/`):** Built in-app themed sharing modals using the existing modal system (sitting below `#metroHeader` on mobile with 100% theme-token colors). Supports live `<canvas>` rendering with 7 self-hosted SIL OFL 1.1 script & serif WOFF2 fonts (`Cormorant Garamond`, `Dancing Script`, `Great Vibes`, `Allura`, `Alex Brush`, `Parisienne`, `Sacramento`, zero external font CDNs), Square (`1:1`), Story (`9:16`), and Wide (`16:9`) formats, Dark/Light scrim, text sizing, PNG download, and Web Share API (`navigator.share` with PNG attachment + URL).
- **`KJVTRUTH` Wordmark & Shared Image URLs (`web/js/share-image.js`, `web/js/app.js`):** Every generated and shared verse image carries the crisp `KJVTRUTH` wordmark + `kjvtruth.org`, and every shared URL encodes the selected share image (e.g. `#/john/3/16?img=aurora-sky`) so opening a shared link jumps straight to the verse and immediately displays that exact shared image with our `KJVTRUTH` wordmark.

## [2.2.2] - 2026-11-30

### Fixed
- **Exact Left-Edge Snap on Every Mobile Pivot (`web/css/theme.css`, `web/js/app.js`):** Added `position: relative` and `92vw` trailing end padding to `#metroPivots` and scrolled directly to `btn.offsetLeft`, so every pivot item — including `counts` and `3 & 7` — snaps flush to the `16px` left edge at both 390 px and 360 px with zero page horizontal scroll.
- **Zero Native Browser Alerts (`web/index.html`, `web/js/app.js`, `web/js/pdf-export.js`):** Replaced all `window.alert()` calls ("Soon" ecosystem tiles, settings import errors, and blocked report popups) with a themed in-app `#infoModal` using the shared theme tokens.
- **Themed Research Report Window (`web/js/pdf-export.js`):** Removed hard-coded screen colors (`#1B365D`, `#111`, `#fff`, `#8B0000`, `#F7F8FA`, `#FFF8DC`); the Report window now inherits the active theme and Dark Mode CSS variables on screen and applies clean light ink-friendly tokens only inside `@media print`.
- **Mobile Table Horizontal Scroll (`web/css/theme.css`, `web/js/app.js`):** Made `3 & 7` and `Counts` tables scroll smoothly sideways inside `.table-wrap` (`width: max-content; min-width: 100%`) without clipping right-hand columns or scrolling the page, and prevented the pivot swipe gesture from hijacking sideways table scrolling.
- **Mobile Access to About (`web/index.html`, `web/js/app.js`):** Added an **`about`** Metro Start Screen tile (`#tileAbout`) and an **About KJV Truth** button inside the Settings modal footer (`#btnSettingsAbout`).

## [2.2.1] - 2026-11-30

### Improved
- **One Shared Windows Phone Pivot Menu Across Every Mobile View & Dialog (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):**
  - Unified `#metroHeader` into a single shared component mounted across the Start Screen, Bible Reader, all study pivots, and every dialog/modal (`themeModal`, `savedModal`, `pickerModal`, `gotoModal`, `settingsModal`, `aboutModal`) at identical geometry (`31px`, `91px` header height) with zero reflow.
  - Added **`start`** as the first item in `#metroPivots` (`start`, `read`, `bible`, `compare`, `words`, `search`, `counts`, `3 & 7`), with authentic Windows Phone single-row horizontal momentum scroll, right-edge fade mask, left-edge active scroll, and zero page-level horizontal scroll.
  - Removed the duplicate `.start-header` and `bible →` button; converted **`theme`** and **`dark`/`light`** into right-aligned plain text links above the pivot menu.
- **Complete Theme Tokenization Everywhere (`web/css/theme.css`, `web/js/tiles.js`, `web/404.html`):**
  - Audited and replaced every non-token hardcoded color across CSS with semantic CSS custom properties (`--dialog-bg`, `--dialog-header`, `--dialog-body`, `--modal-backdrop`, `--focus-ring`, `--text-saved`, `--text-danger`, `--text-placeholder`, `--scrollbar-*`, `--metro-accent-*`, `--tile-*`), themed native form controls, `dialog`, `::backdrop`, `::placeholder`, `::selection`, and scrollbars, and synced `color-scheme` on `<html>` + `<body>`.
  - Fixed `web/404.html` to use dedicated `.page-404` styling so 404 pages render cleanly on both desktop and mobile.

## [2.2.0] - 2026-11-30

### Added
- **Unified Chapter Navigation (Lazarus Desktop + Web Edition):**
  - **Lazarus Desktop (`src/kjvunitmain.lfm`, `src/kjvunitmain.pas`):** Added a chapter navigation bar (`pnlReaderNav`) directly above the reader with action-bound **Previous Chapter (`Ctrl+Left`)**, **Quick Book & Chapter Picker**, and **Next Chapter (`Ctrl+Right`)** controls crossing book boundaries seamlessly.
  - **Web Edition (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Added **Previous / Next chapter** buttons at both the top reader header and the bottom of every chapter (showing the exact next chapter name, e.g., `Next chapter: Exodus 1 ▶` after Genesis 50, hidden after Revelation 22), plus `Ctrl+Left`/`Ctrl+Right` keyboard shortcuts and mobile long-press on `prev`/`next` to step full chapters.
- **Quick Book & Chapter Picker (Lazarus + Web):** Click/tap the chapter header (or **Read → Choose Book & Chapter...**) to pick any of the 66 books (OT / NT grouped) and jump straight to any chapter number grid.
- **Shareable Hash URLs (`/#/book/chapter/verse`, Web):** Every chapter and verse now updates the URL hash (e.g., `https://kjvtruth.org/#/john/3/16`), supporting bookmarks, sharing, direct mobile deep-linking, and browser Back/Forward navigation with zero server code.

## [2.1.0] - 2026-11-30

### Improved
- **Instant Verse of the Day on Mobile & Desktop (`web/js/verseofday.js`, `web/js/app.js`):** Bundled all 60 Pure Cambridge KJV Verse-of-the-Day texts directly into `verseofday.js` so the Start Screen tile paints in `< 1 ms` before `KJV.txt` finishes loading, decoupled the Start Screen Live Tile from the desktop banner's dismiss toggle, and guaranteed a fallback verse so `"Loading today's verse..."` never hangs.
- **Staggered Metro Live Tile Motion (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Added dual faces and staggered independent 5–10 s animations across all 7 Start Screen Live Tiles (mixing slide-up, slide-down, card flip, and classic Windows Phone peek), respecting `prefers-reduced-motion: reduce`.
- **Two-Line Mobile Reader Tabs (`web/css/theme.css`):** Replaced the overflowing single-row scroller with a clean two-row wrapping Metro pivot bar so all 7 tabs (`read`, `bible`, `compare`, `words` / `search`, `counts`, `3 & 7`) display cleanly at 360 px and 390 px with zero clipping.
- **Flat Theme-Matched Metro App Bar & Right-Aligned Header Buttons (`web/index.html`, `web/css/theme.css`):** Replaced circled mixed glyphs with uniform monochrome SVG icons, lowercase labels, a thin Metro accent top border, and accent-highlighted `next` primary action; right-aligned mobile Start Screen header buttons cleanly on a single line.

## [2.0.2] - 2026-11-30

### Fixed
- **Exact-Phrase Highlighting (Lazarus Desktop + Web Edition):** When searching an exact phrase (via **Exact match** or quoted `"phrase"`), both `TKJVHighlighter` (`src/kjvhighlighter.pas`) and `KJVHighlighter` (`web/js/highlighter.js`) now highlight **only** the consecutive matched phrase span instead of highlighting every standalone occurrence of its individual words elsewhere in the verse.

## [2.0.1] - 2026-11-30

### Fixed
- **Lazarus Desktop Dark Mode Checkboxes on Startup (`src/apptheme.pas`, `src/kjvunitmain.pas`):** Forced `HandleNeeded` and explicit `ParentColor := False` / `ParentFont := False` when styling Win32 `TCheckBox` controls, and re-applied `ApplyTheme` in `FormShow` so checkbox labels render in crisp light text immediately at launch without needing to toggle Dark Mode.
- **Web 404 Handling (`web/404.html`):** Added a real branded 404 page so Cloudflare Pages returns genuine HTTP 404 responses for unknown URLs instead of serving `index.html` with 200 OK.
- **Web Caching & Security Headers (`web/_headers`, `web/index.html`):** Narrowed the 1-year immutable `/data/*` cache rule to exact files `/data/KJV.txt` and `/data/xrefs.bin`, canonicalized the inline JSON-LD `<script>` to a single line with its exact SHA-256 hash in an enforcing `Content-Security-Policy` (no `'unsafe-inline'` in `script-src`), and mirrored `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.

## [2.0.0] - 2026-11-30

### Added
- **Saved Verses & Reading Journey (Lazarus Desktop + Web Edition):**
  - **Lazarus Desktop:** Added human-editable `saved_verses.txt` and `reading_progress.txt` persistence next to `kjvtruth.ini`, with **Read → Save Verse (`Ctrl+B`)**, **Read → Saved Verses...** picker dialog, and automatic chapter-visit tracking across all 1,189 chapters.
  - **Web Edition:** Added `☆ Save` / `★ Saved` (`Ctrl+B`) in the Reader header and Read menu, a photo-backed **Saved Verses** Live Tile & collection modal (`Open`, `Copy`, `Remove`), and a **Reading Journey** Live Tile tracking chapters visited (`X / 1,189` + progress bar).
- **Windows Phone 8.1 Metro Start Screen & Ecosystem Hub (`web/`):**
  - Mobile opens directly onto an authentic **Metro Start Screen** with Wide (`2×1`) & Medium (`1×1`) Live Tiles, vertical peek/flip animations, tilt-on-tap physics, and a **`← start`** return button in the mobile header (plus a **`Start`** pill and **View → Start Screen** on desktop).
  - **Curated 12-Image Serene Nature/Wildlife Pack (`web/img/tiles/*.jpg`, 858 KB total):** Zero-API-key, non-religious landscape, water, sky, forest, and wildlife backdrops dynamically matched to verses via safe nature keywords (`web/js/tiles.js`).
  - **Original Windows Phone Accent Themes & Shell Photo Backdrop:** Switch between 8 classic Metro accents (Cobalt, Emerald, Crimson, Amber, Teal, Indigo, Sienna, Steel), Dark/Light modes, and **Serene Nature Photo Shell** vs. **Classic Solid Metro**.
  - **Extensible Ecosystem Tile Registry (`ECOSYSTEM_MODULES`):** Ready-to-grow tile slots for future free KJV Truth modules (*Bible Studies*, *Language Lessons*, etc.).
- **Open Graph & Twitter Social Share Banner:** Added `1200×630` `web/og-share.jpg` with `og:image` and `twitter:card="summary_large_image"`.

## [1.4.3] - 2026-11-30

### Added
- **Exact Match Search Option (Lazarus Desktop + Web Edition):** Added an **Exact match** checkbox (`chkExactMatch` / `acExactMatch`) alongside the other quick search option checkboxes beneath the search bar in both editions, two-way synced with **Search → Exact Phrase** (`Settings.Mode`) and persisted automatically.

### Improved
- **Main Menu Typography & Mobile Metro Polish (`web/`):** Increased desktop menu bar font size (`14px`) and weight (`500`/`700`), bumped mobile Metro pivot headers (`31px`, `400` / `600` active), and tightened edge spacing across the Metro header, Verse of the Day tile, search bar, reader, tab bars, lists, tables, and bottom App Bar to a consistent `16px` mobile grid with safe-area padding.

## [1.4.2] - 2026-11-29

### Fixed
- **Mobile Metro Compare & Verse of the Day Navigation (`web/`):**
  - Automatically selects the first populated Compare sub-tab (`Similar verses` → `Shared phrases` → `Cross references`) when a short verse such as today's Verse of the Day (`1 Peter 5:7`) has 0 similar/phrase matches but active cross-references, instead of landing on an empty tab.
  - Fits all three Compare sub-tabs side-by-side on mobile (`<= 900px`) by hiding the redundant `Search results` tab inside the `compare` pivot (and hiding compare/count tab bars on the dedicated `search` and `3 & 7` pivots).
  - Awaits `selectVerse` on Verse of the Day taps with an async sequence guard (`selectSeq`), and scrolls active verse/tree rows into view whenever switching to the `read` or `bible` Metro pivots.

## [1.4.1] - 2026-11-29

### Added
- **Windows Phone Metro Mobile UI (`web/`):** On screens `<= 900px`, KJV Truth automatically transforms into an authentic retro Windows Phone Metro interface featuring oversized lowercase **Pivot** headers (`read`, `bible`, `compare`, `words`, `search`, `counts`, `3 & 7`), horizontal touch swipe gestures between pivots, pure OLED black (`#000000`) Dark Mode & crisp white Light Mode with Cobalt Blue (`#1BA1E2`) Metro accents, and a classic bottom **Metro App Bar** with circular outlined icon buttons (`prev`, `next`, `go to`, `report`, `theme`, `settings`).

## [1.4.0] - 2026-11-29

### Added
- **Synced Verse of the Day (Lazarus Desktop + Web Edition):** Added a deterministic 60-verse Verse of the Day (`src/verseofday.pas` + `web/js/verseofday.js`) that displays the exact same verse on any calendar date in both editions, with click-to-read navigation, a **Dismiss** button, and a persistent **View → Verse of the Day** toggle (`kjvtruth.ini` / `localStorage`).
- **SEO & Discoverability (`web/`):** Added optimized `<title>`, 163-character meta description, canonical URL (`https://kjvtruth.org/`), Open Graph & Twitter Card tags, JSON-LD `WebApplication` structured data, `web/robots.txt`, and `web/sitemap.xml`.

## [1.3.0] - 2026-11-29

### Added
- **KJV Truth Web Edition (`web/`):** Complete, zero-database, Cloudflare-Pages-ready retro-modern desktop web application with full feature parity to the Lazarus desktop app:
  - **Web Worker `TypedArray` Engine (`web/js/engine.worker.js`):** Mirrors `BibleData`, `SearchEngine`, `CompareEngine`, `CrossRefs`, and `NumberStats` off the main thread (~15 ms average whole-Bible search, 0 mismatches across 40 verification checks in `tests/verify_web_engine.js`).
  - **Packed Binary Cross-References (`web/data/xrefs.bin`, `web/build_data.ps1`):** Packs all 344,794 OpenBible.info cross-references into 2.75 MB raw (~0.9 MB Brotli on Cloudflare Pages).
  - **Retro-Modern Desktop Shell (`web/index.html`, `web/css/theme.css`, `web/js/app.js`):** Classic menu bar with checkmarks & keyboard shortcuts, search-as-you-type bar with tree checkboxes, 4 draggable splitters persisted in `localStorage`, lazy Bible tree with multi-DPI icons & selected-node pointer, custom name highlighter, **Numbers (3 & 7)** tab, Settings modal with live preview, Light & Dark modes, and printable multi-page PDF research reports (`web/js/pdf-export.js`).
  - **Cloudflare Pages Cache Headers (`web/_headers`):** Immutable edge caching for static data and icons.

## [1.2.6] - 2026-11-28

### Changed
- **Top Panel Tree Options:** Moved **Highlight first occurrence in tree** and **Expand tree to match on search** directly beneath the Search box in `Panel1` and added full Dark Mode checkbox text support (`SetCheckBoxTheme` in `AppTheme`) across all forms.
- **Selected Tree Item Glyph:** Added a dedicated multi-DPI selection pointer glyph (`tree_selected`, `Forward_01`) for selected tree nodes while preserving the gold star (`tree_hit`) on the first search occurrence even when selected.

## [1.2.5] - 2026-11-28

### Added
- **Bible Tree Node Icons:** Added multi-DPI (16px, 24px, 32px) icons for the Bible root, books, chapters, verses, and highlighted first search match (`tree_bible`, `tree_book`, `tree_chapter`, `tree_verse`, `tree_hit`) via `ilTabs`.
- **Tree Options Panel (`pnlTreeOpts`):** Added action-bound, INI-persisted checkboxes beneath the Bible tree:
  - **Highlight first occurrence in tree** — O(1) lookup via pre-indexed `VerseNodes` marks the first matching verse with a gold star icon and bold accent highlight in both Light and Dark modes.
  - **Expand tree to match on search** — automatically expands and scrolls the tree to the first matching verse without stealing focus from the search box.
- **Dynamic Tree Tooltips (`NodeHintText`):** Hovering or selecting any root, book, chapter, or verse node dynamically updates the tooltip with verse/word counts, full verse text, and active search match statistics (cached per node for zero hover overhead).

## [1.2.4] - 2026-11-28

### Fixed
- **Dark Mode Button Styling (`TSpeedButton` & `TButton`):** Added custom dark-mode painting for `TSpeedButton` controls (rounded dark surface, crisp border, hover/pressed/disabled states) and proper Win10/11 `DarkMode_Explorer` / default theme toggling for `TButton` controls so buttons keep a clean, modern style in both Dark and Light modes.

## [1.2.3] - 2026-11-28

### Added
- **Multi-DPI Tab Glyphs (`TImageList` `ilTabs` & `assets/icons/`):** Added high-resolution (16px, 24px, 32px scaled) Lazarus PNG icons to all tabs in `pgResults` (*Similar verses*, *Shared phrases*, *Cross references*, *Search results*) and `pgStats` (*Counts summary*, *Counts by book*, *Counts by chapter*, *Numbers (3 & 7)*) so every tab is visually distinct and crisp at any display DPI.

### Fixed
- **Dark Mode Table Header Text (`SysHeader32`):** Subclassed `TListView` `WM_NOTIFY` (`NM_CUSTOMDRAW` on the header control) in `AppTheme` so column header text renders in crisp light gray (`#E6E6E6`) on the dark header bar in Dark Mode and reverts cleanly in Light Mode.

## [1.2.2] - 2026-11-28

### Fixed
- **Splitter Ordering & Vertical/Horizontal Panel Resizing:** Added `AlignSplitters` (run on restore and first show) so `Splitter1`–`Splitter4` never jump to the wrong side of their panels when restoring larger sizes from `kjvtruth.ini` or maximizing on ultrawide/high-DPI monitors. Increased splitter hit area to 8px with `AutoSnap = False`, `Beveled = True`, and a subtle 3-dot grip bar so every panel scales smoothly both vertically and horizontally.

## [1.2.1] - 2026-11-28

### Fixed
- **Dark Mode TreeView & ListView Rendering:** Disabled `tvoThemedDraw` in dark mode and added `OnCustomDrawItem` / `OnCustomDrawSubItem` handlers on `TreeView1`, `lvBooks`, `lvChapters`, `lvNumbers`, and `lvVerseWords` (plus dark column header theming via `DarkMode_ItemsView` and visible expand signs) so every tree node and table row renders with crisp light text on dark backgrounds.

## [1.2.0] - 2026-11-28

### Added
- **Custom Holy Bible Application Icon** (`KJVTruth.ico`, `KJVTruth.res`): Multi-resolution (16×16 through 256×256) transparent rounded-square burgundy-and-gold Bible icon embedded in the executable, window title bar, taskbar, and system tray.
- **Full Modern Dark Mode** (`src/apptheme.pas`, **View → Dark Mode** / `Ctrl+D` / tray menu):
  - Native Windows 10/11 dark title bars via `dwmapi.dll` (`DwmSetWindowAttribute`).
  - Native dark scrollbars and modern list/tree styling via `uxtheme.dll` (`SetWindowTheme 'DarkMode_Explorer'`).
  - Cohesive dark palette across the main window, Settings dialog, TreeView, ListViews, SynEdit editors, memos, and panels.
  - Automatic luminance lifting in `TKJVHighlighter` so all biblical name highlight colors stay crisp and readable on dark backgrounds.
- **Complete Window & Draggable Control Persistence** (`kjvtruth.ini`): Saves and restores window position (with multi-monitor bounds clamping), normal vs. maximized state, active result/stats tabs, and all draggable splitter positions (`TreeWidth`, `WordsPanelWidth`, `BottomHeight`, `ReaderHeight`).

### Improved
- **Performance:** Added change-detection caching in `StatusTimerTimer` to avoid redundant status-bar repaints, and wrapped theme transitions in `DisableAlign`/`EnableAlign` for instant, flicker-free switching.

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
