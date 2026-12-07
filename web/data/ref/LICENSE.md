# Data Provenance & Open-Source / Public-Domain Licenses

This dataset (`build/biblical_reference.db` and `build/json/`) is generated programmatically
by `scripts/fetch_sources.py` and `scripts/build_db.py` with **zero LLM-generated text and
zero manual alterations** to the historical definitions or Scripture text.

## Included Source Datasets

| Dataset | Upstream Source / Commit | License | Raw SHA-256 (prefix) |
| --- | --- | --- | --- |
| King James Version (KJV) with Strong's Numbers (USFX XML Archive) | `eBible.org (Michael Paul Johnson / Public Domain KJV + Strong's)` | Public Domain (outside UK Crown copyright) | `d3481ff66341ab19…` |
| Strong's Exhaustive Concordance Hebrew & Aramaic Lexicon (JS/JSON) | `openscriptures/strongs (commit 0acd2f251c2d)` | CC-BY-SA 3.0 (derived from Public Domain James Strong 1890/1894) | `5ce6aeed551c709f…` |
| Strong's Hebrew & Aramaic Lexicon OSIS XML (language metadata) | `openscriptures/strongs (commit 0acd2f251c2d)` | CC-BY-SA 3.0 (derived from Public Domain James Strong 1890/1894) | `1f9659ea208f4c49…` |
| Strong's Exhaustive Concordance Greek Lexicon (JS/JSON) | `openscriptures/strongs (commit 0acd2f251c2d)` | CC-BY-SA 3.0 (derived from Public Domain James Strong 1890) | `7624ee738ae47e80…` |
| Strong's Greek Lexicon XML 1.4 (pronunciation metadata) | `openscriptures/strongs (commit 0acd2f251c2d)` | CC-BY-SA 3.0 / Public Domain (James Strong 1890; XML by Ulrik Petersen) | `df928f01b37632f8…` |
| Noah Webster's 1828 American Dictionary of the English Language | `kayson-argyle/websters_1828 (commit c1d8bccb763a)` | Public Domain (Noah Webster, 1828) | `46144eef66d47446…` |
| Easton's Illustrated Bible Dictionary (3rd Edition, 1897, ThML XML) | `Christian Classics Ethereal Library (ccel.org/ccel/easton/ebd2)` | Public Domain (M. G. Easton, 1897) | `10e3f432e38ee819…` |

## Attribution & License Terms

1. **King James Version (KJV) with Strong's Tags (`eng-kjv2006_usfx.xml`)**
   - Source: eBible.org (`https://ebible.org/Scriptures/eng-kjv2006_usfx.zip`).
   - Status: Public Domain worldwide (note: in the United Kingdom, Crown letters patent govern commercial printing of the Authorized Version; see bundled `data/raw/eng-kjv2006_copr.htm`).

2. **Strong's Exhaustive Concordance Hebrew, Aramaic & Greek Lexicons (1890 / 1894)**
   - Original author: James Strong, S.T.D., LL.D. (1890 / 1894 — Public Domain).
   - Digital XML/JSON edition: **Open Scriptures** (`https://github.com/openscriptures/strongs`, commit `0acd2f251c2d`), with Greek XML prepared by Ulrik Petersen and Hebrew Unicode editing by David Troidl / David Instone-Brewer.
   - License: **Creative Commons Attribution-ShareAlike 3.0 Unported (CC-BY-SA 3.0)**. Any redistribution of the Strong's lexicon files must preserve this attribution and ShareAlike license notice.

3. **Noah Webster's 1828 *An American Dictionary of the English Language***
   - Original author: Noah Webster, LL.D. (1828 — Public Domain).
   - Digital text archive: `https://github.com/kayson-argyle/websters_1828` (commit `c1d8bccb763a`).
   - Status: **Public Domain**. Definitions and KJV scripture citations are preserved verbatim.

4. **Easton's *Illustrated Bible Dictionary* (3rd Edition, 1897)**
   - Original author: Matthew George Easton, M.A., D.D. (1897 — Public Domain).
   - Digital ThML XML edition: **Christian Classics Ethereal Library (CCEL)** (`https://ccel.org/ccel/easton/ebd2.xml`).
   - Status: **Public Domain**.

5. **Programmatically Derived First Mentions Index & Pipeline Scripts**
   - Generated deterministically via canonical sequential scan (`Gen.1.1` through `Rev.22.21`) linking KJV tokens, Strong's IDs, Webster's 1828 headwords, and Easton's 1897 entries.
   - Full SHA-256 hashes of every raw input file are recorded in `data/raw/MANIFEST.json`, and hashes of every build output are recorded in `build/json/manifest.json`.
