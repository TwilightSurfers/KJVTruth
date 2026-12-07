#!/usr/bin/env python3
"""
export_web_ref.py - Stages compact, lazy-loadable static JSON bundles from
build/biblical_reference.db and build/json/ into web/data/ref/ for the KJV Truth
web/mobile app (Cloudflare Pages + offline-first Service Worker).

Zero text alterations: every definition, lemma, and citation comes verbatim from
build/biblical_reference.db.
"""

from __future__ import annotations

import json
import shutil
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BUILD_DB = ROOT_DIR / "build" / "biblical_reference.db"
BUILD_JSON = ROOT_DIR / "build" / "json"
WEB_REF = ROOT_DIR / "web" / "data" / "ref"


def write_compact(path: Path, payload: object) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


def main() -> int:
    if not BUILD_DB.exists() or not BUILD_JSON.exists():
        print("Missing build/biblical_reference.db or build/json/. Run scripts/build_db.py first.", file=sys.stderr)
        return 1

    WEB_REF.mkdir(parents=True, exist_ok=True)

    # 1. Copy Strong's Hebrew & Greek JSONs + LICENSE.md
    for fname in ["strongs_hebrew.json", "strongs_greek.json", "LICENSE.md"]:
        shutil.copy2(BUILD_JSON / fname, WEB_REF / fname)

    # 2. Copy Webster's 1828 alphabetical shards (a.json..z.json + index.json)
    web_dst = WEB_REF / "webster_1828"
    if web_dst.exists():
        shutil.rmtree(web_dst)
    shutil.copytree(BUILD_JSON / "webster_1828", web_dst)

    # 3. Copy Theological / Easton's First Mentions verbatim
    shutil.copy2(BUILD_JSON / "first_mentions_theological.json", WEB_REF / "first_mentions_theological.json")

    conn = sqlite3.connect(f"file:{BUILD_DB}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        # 4. Compact First Mentions (English KJV words: tuple format for fast mobile fetch)
        # Format: [term, display, strongs_id, webster_headword, is_major, first_verse_id, first_osis_ref, total_kjv_count]
        eng_rows = conn.execute(
            """
            SELECT term, display_term, strongs_id, webster_headword, is_major_biblical_term,
                   first_verse_id, first_osis_ref, total_kjv_count
            FROM first_mentions
            WHERE term_type = 'english_word'
            ORDER BY first_verse_id, term
            """
        ).fetchall()
        eng_sz = write_compact(
            WEB_REF / "first_mentions_english.json",
            {
                "fields": ["term", "display", "strongs", "webster", "major", "vid", "osis", "count"],
                "rows": [
                    [
                        r["term"],
                        r["display_term"],
                        r["strongs_id"] or "",
                        r["webster_headword"] or "",
                        1 if r["is_major_biblical_term"] else 0,
                        r["first_verse_id"],
                        r["first_osis_ref"],
                        r["total_kjv_count"],
                    ]
                    for r in eng_rows
                ],
            },
        )

        # 5. Compact First Mentions (Strong's lemmas)
        # Format: [strongs_id, first_verse_id, first_osis_ref, webster_headword, total_kjv_count]
        str_rows = conn.execute(
            """
            SELECT strongs_id, first_verse_id, first_osis_ref, webster_headword, total_kjv_count
            FROM first_mentions
            WHERE term_type = 'strongs_lemma'
            ORDER BY first_verse_id, strongs_id
            """
        ).fetchall()
        str_sz = write_compact(
            WEB_REF / "first_mentions_strongs.json",
            {
                "fields": ["strongs", "vid", "osis", "webster", "count"],
                "rows": [
                    [
                        r["strongs_id"],
                        r["first_verse_id"],
                        r["first_osis_ref"],
                        r["webster_headword"] or "",
                        r["total_kjv_count"],
                    ]
                    for r in str_rows
                ],
            },
        )

        # 6. Ultra-compact per-book Strong's token arrays (lazy-loaded per book for Verse Lexicon / Interlinear)
        # Format per book (1..66): { "book_num": 1, "v": { "1:1": [["In"], ["the"], ["beginning","H7225"], ...] } }
        v_dst = WEB_REF / "verses_by_book"
        if v_dst.exists():
            shutil.rmtree(v_dst)
        v_dst.mkdir(parents=True, exist_ok=True)

        by_book: dict[int, dict[str, list]] = defaultdict(dict)
        for r in conn.execute("SELECT book_num, chapter, verse, kjv_tagged_json FROM verses ORDER BY verse_id"):
            toks = json.loads(r["kjv_tagged_json"])
            compact_toks = [[t["word"], t["strongs"][0]] if t["strongs"] else [t["word"]] for t in toks]
            by_book[r["book_num"]][f"{r['chapter']}:{r['verse']}"] = compact_toks

        total_book_bytes = 0
        for bnum in sorted(by_book.keys()):
            total_book_bytes += write_compact(v_dst / f"{bnum:02d}.json", {"b": bnum, "v": by_book[bnum]})

        print(f"Staged web/data/ref/ successfully:")
        print(f"  first_mentions_english.json:     {eng_sz / 1024:,.1f} KB ({len(eng_rows):,} rows)")
        print(f"  first_mentions_strongs.json:     {str_sz / 1024:,.1f} KB ({len(str_rows):,} rows)")
        print(f"  first_mentions_theological.json: {(WEB_REF / 'first_mentions_theological.json').stat().st_size / 1024:,.1f} KB")
        print(f"  strongs_hebrew.json:             {(WEB_REF / 'strongs_hebrew.json').stat().st_size / 1024:,.1f} KB")
        print(f"  strongs_greek.json:              {(WEB_REF / 'strongs_greek.json').stat().st_size / 1024:,.1f} KB")
        print(f"  verses_by_book/ (66 books):      {total_book_bytes / 1024:,.1f} KB total")
        print(f"  webster_1828/ (26 shards):       {sum(p.stat().st_size for p in web_dst.glob('*.json')) / 1024:,.1f} KB total")
    finally:
        conn.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
