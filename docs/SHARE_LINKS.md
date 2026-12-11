# Verse Share Links & Dynamic Open Graph Previews (Cloudflare Pages)

This document explains how KJV Truth verse share links work on **kjvtruth.org** and why a Cloudflare Pages Function is used alongside the static SPA.

---

## Why Hash URLs Alone Are Not Enough

Inside the single-page web app, verses are addressed via hash routes such as:

```text
https://kjvtruth.org/#/john/3/16?s=em
```

Browsers and social/messaging link-preview crawlers (iMessage, SMS, WhatsApp, Facebook, X/Twitter, Discord, Slack) **never send the `#...` fragment to the server**. When someone copies and pastes a hash-only URL, the crawler requests `GET https://kjvtruth.org/` and receives the static homepage `<meta property="og:image" content="https://kjvtruth.org/og-share.jpg?v=2">` instead of the shared verse and background photo.

---

## How `/v/...` Share Links Operate on Cloudflare Pages

Copied share URLs use a clean, crawlable path served by a **Cloudflare Pages Function**:

```text
https://kjvtruth.org/v/<book-slug>/<chapter>/<verse>?s=<2-char-code>
```

Example:

```text
https://kjvtruth.org/v/john/3/16?s=em
```

### Runtime Architecture

1. **Cloudflare Pages Function (`functions/v/[[path]].js`):**
   - Cloudflare Pages (`root_dir: ""`, `destination_dir: "web"`) automatically compiles the repository-root `functions/` directory alongside static assets in `web/`.
   - When a request hits `/v/<book-slug>/<chapter>/<verse>?s=XX`:
     - **Method, Book & Verse Validation:** Only `GET` and `HEAD` are accepted (all other methods return `405 Method Not Allowed` with `Allow: GET, HEAD`). `<book-slug>` is matched strictly against the 66 canonical KJV books (plus `psalms` → `Psalm`) with `URIError`-safe decoding, and `<chapter>` / `<verse>` must be strict canonical positive integers (`/^[1-9]\d{0,2}$/`).
     - **Verbatim Scripture Lookup:** The function reads the immutable `/data/KJV.txt` asset via `env.ASSETS.fetch()` (cached in Worker isolate memory) and looks up the exact Pure Cambridge Edition verse text. Invalid book/chapter/verse combinations receive a `302` redirect to `/` with `Cache-Control: no-store` and full security headers.
     - **Allowlisted Share Style Decode (`?s=XX`):** The 2-character opaque base-36 token `?s=XX` is decoded using the exact bijective codec from `web/js/share-image.js` (`mod 1296`, `mul 179`, `inv 1115`, `add 277`), selecting strictly from the hardcoded 12 pre-approved `img/share/*.jpg` photos. Legacy `?img=<id>&font=...&size=...&scrim=...` links on `/v/...` are also validated against strict photo, 9-font (`SHARE_FONT_IDS`), size, and scrim allowlists. Invalid or unknown codes never load external URLs and fall back safely to `/og-share.jpg?v=2`.
     - **Dynamic Open Graph & Twitter Card Response:** Returns minimal, strict-CSP HTML (`default-src 'none'; img-src 'self'; style-src 'unsafe-inline'`) containing:
       - `og:title` / `twitter:title`: `<Book> <Ch>:<V> — KJV Truth`
       - `og:description` / `twitter:description`: the exact unaltered KJV verse quote
       - `og:image` / `twitter:image`: `https://kjvtruth.org/img/share/<selected-photo>.jpg` with exact `og:image:width` and `og:image:height`
       - `<meta http-equiv="refresh" content="0;url=/#/<book-slug>/<chapter>/<verse>?s=XX">` (plus a visible fallback link) so human visitors immediately land inside the full KJV Truth web app on that exact verse and share card, with zero inline JavaScript.
     - **Edge Caching:** Responses are cached with `Cache-Control: public, max-age=3600, s-maxage=86400`.

2. **Offline PWA Support (`web/sw.js`):**
   - When online, the Service Worker passes `/v/...` requests to Cloudflare Pages.
   - When offline, `web/sw.js` intercepts `/v/<rest><search>` and redirects directly to `/#/<rest><search>` so shared links still open cleanly offline from the cached PWA.

3. **Backward Compatibility:**
   - Direct `#/book/chapter/verse?s=XX` and legacy `#/book/chapter/verse?img=...` URLs continue to work seamlessly inside `web/js/app.js`.

---

## Maintenance Notes

- **Keep `SHARE_PHOTOS` in sync:** Whenever adding new share background photos (for example, future unlockable backgrounds), append them in the **exact same order** to both:
  - `web/js/share-image.js` (`SHARE_PHOTOS`)
  - `functions/v/[[path]].js` (`SHARE_PHOTOS`)
  *(The 2-character base-36 codec supports up to 24 share photos × 9 fonts × 3 sizes × 2 scrims = 1,296 combinations without breaking previously shared links.)*
- **Local Development:** Plain static servers (`python -m http.server --directory web`) serve static files only and do not execute Cloudflare Pages Functions. To test `/v/...` edge previews locally, run `npx wrangler pages dev web`.
