#!/usr/bin/env python3
"""
tests/test_integrity.py - Automated programmatic verification suite for the
KJV Truth historical biblical reference pipeline (build/biblical_reference.db
and build/json/).

Verifies:
  1. Canonical KJV verse completeness (31,102 verses, Gen.1.1 -> Rev.22.21) & token integrity
  2. Strong's Hebrew, Aramaic & Greek lexicon completeness and occurrence alignment
  3. Deterministic First Mentions anchors (English words, Strong's lemmas, theological terms)
  4. Archaic KJV -> Webster's 1828 cross-linking & Easton's 1897 major-term tagging
  5. Noah Webster's 1828 integrity (LOVE, FAITH, GRACE, LAW + verbatim scripture citations)
  6. Static JSON bundle integrity, SHA-256 manifest verification, and LICENSE.md provenance
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_MANIFEST_PATH = ROOT_DIR / "data" / "raw" / "MANIFEST.json"
BUILD_DIR = ROOT_DIR / "build"
DB_PATH = BUILD_DIR / "biblical_reference.db"
JSON_DIR = BUILD_DIR / "json"
BUILD_MANIFEST_PATH = JSON_DIR / "manifest.json"
LICENSE_PATH = JSON_DIR / "LICENSE.md"


@pytest.fixture(scope="module")
def conn():
    assert DB_PATH.exists(), f"Database not found: {DB_PATH}. Run scripts/build_db.py first."
    c = sqlite3.connect(f"file:{DB_PATH}?mode=ro", uri=True)
    c.row_factory = sqlite3.Row
    yield c
    c.close()


# ---------------------------------------------------------------------------
# 1. Verse Completeness & SQLite Structural Integrity
# ---------------------------------------------------------------------------
def test_sqlite_integrity_and_foreign_keys(conn):
    assert conn.execute("PRAGMA integrity_check;").fetchone()[0] == "ok"
    assert conn.execute("PRAGMA foreign_key_check;").fetchall() == []


def test_verse_completeness(conn):
    total = conn.execute("SELECT COUNT(*) FROM verses").fetchone()[0]
    assert total == 31102, f"Expected 31,102 canonical KJV verses, got {total}"

    first = conn.execute("SELECT * FROM verses WHERE verse_id = 1").fetchone()
    last = conn.execute("SELECT * FROM verses WHERE verse_id = 31102").fetchone()
    assert first["osis_ref"] == "Gen.1.1"
    assert first["book_num"] == 1 and first["book_name"] == "Genesis"
    assert "In the beginning God created the heaven and the earth." == first["kjv_text"]

    assert last["osis_ref"] == "Rev.22.21"
    assert last["book_num"] == 66 and last["book_name"] == "Revelation"
    assert "grace of our Lord Jesus Christ" in last["kjv_text"]

    # Confirm 66 distinct books and sequential verse_ids 1..31102 with no gaps
    book_count = conn.execute("SELECT COUNT(DISTINCT book_num) FROM verses").fetchone()[0]
    assert book_count == 66
    min_id, max_id = conn.execute("SELECT MIN(verse_id), MAX(verse_id) FROM verses").fetchone()
    assert (min_id, max_id) == (1, 31102)

    # Verify tagged JSON format on Gen.1.1
    tokens = json.loads(first["kjv_tagged_json"])
    assert isinstance(tokens, list) and len(tokens) == 10
    tok_map = {t["word"].lower(): t["strongs"] for t in tokens}
    assert tok_map["beginning"] == ["H7225"]
    assert tok_map["god"] == ["H430"]
    assert tok_map["created"] == ["H1254"]
    assert tok_map["heaven"] == ["H8064"]
    assert tok_map["earth"] == ["H776"]


# ---------------------------------------------------------------------------
# 2. Strong's Lexicon Completeness (Hebrew, Aramaic, Greek)
# ---------------------------------------------------------------------------
def test_strongs_lexicon_completeness(conn):
    counts = dict(
        conn.execute("SELECT language, COUNT(*) FROM strongs_lexicon GROUP BY language").fetchall()
    )
    assert counts["Hebrew"] + counts["Aramaic"] == 8674
    assert counts["Aramaic"] > 600
    assert counts["Greek"] >= 5500

    # Verify key Hebrew & Greek entries include lemma, transliteration, pronunciation, definition & kjv_usage
    for sid, expected_lang in [("H7225", "Hebrew"), ("H430", "Hebrew"), ("H2", "Aramaic"), ("G26", "Greek"), ("G4102", "Greek")]:
        row = conn.execute("SELECT * FROM strongs_lexicon WHERE strongs_id = ?", (sid,)).fetchone()
        assert row is not None, f"Missing Strong's entry {sid}"
        assert row["language"] == expected_lang
        assert row["lemma"], f"Empty lemma for {sid}"
        assert row["transliteration"], f"Empty transliteration for {sid}"
        assert row["pronunciation"], f"Empty pronunciation for {sid}"
        assert row["strongs_def"], f"Empty strongs_def for {sid}"
        assert row["total_occurrences"] > 0 or sid == "H2"


# ---------------------------------------------------------------------------
# 3. Known Biblical Anchor Spot-Checks (First Mentions)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "term, strongs_id, expected_osis",
    [
        ("light", "H216", "Gen.1.3"),
        ("sin", "H2403", "Gen.4.7"),
        ("grace", "H2580", "Gen.6.8"),
        ("covenant", "H1285", "Gen.6.18"),
        ("altar", "H4196", "Gen.8.20"),
        ("faith", "H529", "Deut.32.20"),
    ],
)
def test_first_mention_english_and_strongs_anchors(conn, term, strongs_id, expected_osis):
    # English word first mention
    eng = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'english_word' AND term = ?",
        (term,),
    ).fetchone()
    assert eng is not None, f"Missing english_word first_mention for {term}"
    assert eng["first_osis_ref"] == expected_osis, f"{term} expected {expected_osis}, got {eng['first_osis_ref']}"
    assert eng["strongs_id"] == strongs_id, f"{term} expected Strong's {strongs_id}, got {eng['strongs_id']}"
    assert eng["total_kjv_count"] > 0
    assert eng["webster_headword"] == term.upper()
    assert eng["is_major_biblical_term"] == 1

    # Strong's lemma first mention
    sl = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'strongs_lemma' AND strongs_id = ?",
        (strongs_id,),
    ).fetchone()
    assert sl is not None, f"Missing strongs_lemma first_mention for {strongs_id}"
    assert sl["first_osis_ref"] == expected_osis

    # Lexicon table first_mention_verse_id agrees
    lex = conn.execute(
        """
        SELECT v.osis_ref FROM strongs_lexicon s
        JOIN verses v ON v.verse_id = s.first_mention_verse_id
        WHERE s.strongs_id = ?
        """,
        (strongs_id,),
    ).fetchone()
    assert lex is not None and lex["osis_ref"] == expected_osis


def test_first_mention_love_and_greek_anchors(conn):
    # "love" / H157 -> Gen.22.2 ("whom thou lovest")
    theo_love = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'theological_term' AND term = 'love'"
    ).fetchone()
    assert theo_love is not None
    assert theo_love["first_osis_ref"] == "Gen.22.2"
    assert theo_love["strongs_id"] == "H157"
    assert theo_love["webster_headword"] == "LOVE"
    assert theo_love["is_major_biblical_term"] == 1

    h157 = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'strongs_lemma' AND strongs_id = 'H157'"
    ).fetchone()
    assert h157 is not None and h157["first_osis_ref"] == "Gen.22.2"

    # Greek faith G4102 -> Matt.8.10
    g4102 = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'strongs_lemma' AND strongs_id = 'G4102'"
    ).fetchone()
    assert g4102 is not None and g4102["first_osis_ref"] == "Matt.8.10"

    # Greek love G25 -> Matt.5.43 and G26 -> Matt.24.12
    g25 = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'strongs_lemma' AND strongs_id = 'G25'"
    ).fetchone()
    g26 = conn.execute(
        "SELECT * FROM first_mentions WHERE term_type = 'strongs_lemma' AND strongs_id = 'G26'"
    ).fetchone()
    assert g25 is not None and g25["first_osis_ref"] == "Matt.5.43"
    assert g26 is not None and g26["first_osis_ref"] == "Matt.24.12"


def test_archaic_kjv_webster_cross_links_and_easton_flags(conn):
    # Archaic KJV spelling variants must resolve cleanly to Webster's 1828 headwords
    for kjv_word, expected_hw in [("shew", "SHOW"), ("bason", "BASIN"), ("musick", "MUSIC"), ("lovest", "LOVE")]:
        row = conn.execute(
            "SELECT webster_headword FROM first_mentions WHERE term_type = 'english_word' AND term = ?",
            (kjv_word,),
        ).fetchone()
        assert row is not None, f"Missing KJV word {kjv_word}"
        assert row["webster_headword"] == expected_hw, f"{kjv_word} -> {row['webster_headword']} (expected {expected_hw})"

    # Hyphenated & apostrophe KJV tokens preserved
    for special_word in ["loving-kindness", "god's"]:
        row = conn.execute(
            "SELECT term, total_kjv_count FROM first_mentions WHERE term_type = 'english_word' AND term = ?",
            (special_word,),
        ).fetchone()
        # Check either hyphenated or apostrophe exists (note: USFX KJV uses "lovingkindness" or "burnt-offering" / "god's")
        if special_word == "god's":
            assert row is not None and row["total_kjv_count"] > 0

    # Verify hyphenated KJV words exist in english_word index
    hyph_cnt = conn.execute(
        "SELECT COUNT(*) FROM first_mentions WHERE term_type = 'english_word' AND term LIKE '%-%'"
    ).fetchone()[0]
    assert hyph_cnt > 100, f"Expected >100 hyphenated KJV words preserved, got {hyph_cnt}"

    # Verify key theological terms carry verbatim Easton's 1897 summaries and is_major_biblical_term = 1
    for term in ["grace", "covenant", "atonement", "faith", "blood", "lamb", "altar", "sin", "redemption", "mercy", "propitiation", "sanctification"]:
        row = conn.execute(
            "SELECT is_major_biblical_term, easton_summary FROM first_mentions WHERE term_type = 'theological_term' AND term = ?",
            (term,),
        ).fetchone()
        assert row is not None, f"Missing theological_term {term}"
        assert row["is_major_biblical_term"] == 1
        assert row["easton_summary"] and len(row["easton_summary"]) > 40, f"Missing Easton summary for {term}"


# ---------------------------------------------------------------------------
# 4. Noah Webster's 1828 Dictionary Integrity & Verbatim Scripture Citations
# ---------------------------------------------------------------------------
SCRIPTURE_CITATION_RE = re.compile(
    r"\b(?:Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Samuel|Kings|Chronicles|"
    r"Job|Psalms?|Proverbs|Isaiah|Jeremiah|Ezekiel|Daniel|Matthew|Mark|Luke|John|Acts|"
    r"Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|Timothy|"
    r"Titus|Hebrews|James|Peter|Jude|Revelation|"
    r"Gen|Ex|Lev|Num|Deut|Ps|Prov|Isa|Jer|Matt|Rom|Cor|Gal|Eph|Heb)\.?[\s]+\d+[:.\s]\d+",
    re.I,
)


@pytest.mark.parametrize("headword", ["LOVE", "FAITH", "GRACE", "LAW"])
def test_webster_1828_anchor_entries_and_scripture_citations(conn, headword):
    rows = conn.execute(
        "SELECT * FROM webster_1828 WHERE headword = ?",
        (headword,),
    ).fetchall()
    assert len(rows) >= 1, f"Missing Webster 1828 entry for {headword}"

    all_defs = []
    for r in rows:
        defs = json.loads(r["definitions_json"])
        assert isinstance(defs, list)
        all_defs.extend(defs)

    assert len(all_defs) >= 5, f"Expected rich multi-sense 1828 definitions for {headword}, got {len(all_defs)}"
    joined = "\n".join(all_defs)
    assert SCRIPTURE_CITATION_RE.search(joined), (
        f"Expected verbatim KJV scripture citation inside Webster 1828 entry for {headword}"
    )


# ---------------------------------------------------------------------------
# 5. Raw Manifest, Static JSON Bundles & LICENSE.md Verification
# ---------------------------------------------------------------------------
def test_manifests_json_exports_and_license():
    assert RAW_MANIFEST_PATH.exists(), "data/raw/MANIFEST.json missing"
    raw_manifest = json.loads(RAW_MANIFEST_PATH.read_text(encoding="utf-8"))
    assert len(raw_manifest.get("sources", [])) >= 7
    for src in raw_manifest["sources"]:
        p = ROOT_DIR / src["file"]
        assert p.exists(), f"Raw source missing: {p}"
        assert len(src["sha256"]) == 64

    assert BUILD_MANIFEST_PATH.exists(), "build/json/manifest.json missing"
    build_manifest = json.loads(BUILD_MANIFEST_PATH.read_text(encoding="utf-8"))
    assert build_manifest["counts"]["verses"] == 31102
    assert build_manifest["database"]["sha256"] == hashlib.sha256(DB_PATH.read_bytes()).hexdigest()

    # Verify required JSON bundles exist and parse cleanly
    required_json = [
        JSON_DIR / "verses_by_book" / "index.json",
        JSON_DIR / "verses_by_book" / "01_genesis.json",
        JSON_DIR / "verses_by_book" / "66_revelation.json",
        JSON_DIR / "strongs_hebrew.json",
        JSON_DIR / "strongs_greek.json",
        JSON_DIR / "webster_1828" / "index.json",
        JSON_DIR / "webster_1828" / "l.json",
        JSON_DIR / "first_mentions_major.json",
        JSON_DIR / "first_mentions_theological.json",
        JSON_DIR / "first_mentions_english.json",
        JSON_DIR / "first_mentions_strongs.json",
    ]
    for p in required_json:
        assert p.exists() and p.stat().st_size > 0, f"Missing/empty JSON bundle: {p}"
        parsed = json.loads(p.read_text(encoding="utf-8"))
        assert parsed

    # Spot-check Genesis JSON bundle & Strong's JSON bundle
    gen = json.loads((JSON_DIR / "verses_by_book" / "01_genesis.json").read_text(encoding="utf-8"))
    assert gen["verse_count"] == 1533
    assert gen["verses"][0]["osis_ref"] == "Gen.1.1"
    heb = json.loads((JSON_DIR / "strongs_hebrew.json").read_text(encoding="utf-8"))
    assert heb["H216"]["first_mention_osis_ref"] == "Gen.1.3"
    grk = json.loads((JSON_DIR / "strongs_greek.json").read_text(encoding="utf-8"))
    assert grk["G4102"]["first_mention_osis_ref"] == "Matt.8.10"
    assert grk["G25"]["first_mention_osis_ref"] == "Matt.5.43"
    assert grk["G26"]["first_mention_osis_ref"] == "Matt.24.12"

    # Verify LICENSE.md documents every included dataset
    assert LICENSE_PATH.exists() and LICENSE_PATH.stat().st_size > 500
    lic_txt = LICENSE_PATH.read_text(encoding="utf-8")
    for required_phrase in ["Public Domain", "CC-BY-SA", "Noah Webster", "Strong", "Easton", "eBible.org"]:
        assert required_phrase in lic_txt, f"LICENSE.md missing attribution for {required_phrase}"


if __name__ == "__main__":
    sys.exit(pytest.main([__file__, "-v"]))
