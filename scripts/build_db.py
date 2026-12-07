#!/usr/bin/env python3
"""
build_db.py - Deterministic ingestion, normalization, cross-linking, SQLite database
builder, and static JSON exporter for the KJV Truth historical Bible reference dataset.

Unifies strictly verified public-domain / open-licensed raw sources in data/raw/:
  1. KJV Bible with Strong's numbers (eBible.org USFX XML, 31,102 canonical verses)
  2. Strong's Exhaustive Concordance (1890/1894) Hebrew, Aramaic & Greek Lexicons
  3. Noah Webster's 1828 American Dictionary of the English Language
  4. Easton's Illustrated Bible Dictionary (1897, CCEL ThML XML)

Zero LLM-generated text. Zero paraphrasing or modernization of historical definitions.
Outputs:
  - build/biblical_reference.db
  - build/json/ (verses_by_book/, strongs_hebrew.json, strongs_greek.json,
                 webster_1828/, first_mentions_*.json, manifest.json, LICENSE.md)
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import sqlite3
import sys
import time
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"
BUILD_DIR = ROOT_DIR / "build"
DB_PATH = BUILD_DIR / "biblical_reference.db"
JSON_DIR = BUILD_DIR / "json"

# Canonical 66 Protestant books: (book_num, usfx_code, osis_code, book_name, slug)
CANONICAL_BOOKS = [
    (1, "GEN", "Gen", "Genesis", "genesis"),
    (2, "EXO", "Exod", "Exodus", "exodus"),
    (3, "LEV", "Lev", "Leviticus", "leviticus"),
    (4, "NUM", "Num", "Numbers", "numbers"),
    (5, "DEU", "Deut", "Deuteronomy", "deuteronomy"),
    (6, "JOS", "Josh", "Joshua", "joshua"),
    (7, "JDG", "Judg", "Judges", "judges"),
    (8, "RUT", "Ruth", "Ruth", "ruth"),
    (9, "1SA", "1Sam", "1 Samuel", "1-samuel"),
    (10, "2SA", "2Sam", "2 Samuel", "2-samuel"),
    (11, "1KI", "1Kgs", "1 Kings", "1-kings"),
    (12, "2KI", "2Kgs", "2 Kings", "2-kings"),
    (13, "1CH", "1Chr", "1 Chronicles", "1-chronicles"),
    (14, "2CH", "2Chr", "2 Chronicles", "2-chronicles"),
    (15, "EZR", "Ezra", "Ezra", "ezra"),
    (16, "NEH", "Neh", "Nehemiah", "nehemiah"),
    (17, "EST", "Esth", "Esther", "esther"),
    (18, "JOB", "Job", "Job", "job"),
    (19, "PSA", "Ps", "Psalms", "psalms"),
    (20, "PRO", "Prov", "Proverbs", "proverbs"),
    (21, "ECC", "Eccl", "Ecclesiastes", "ecclesiastes"),
    (22, "SNG", "Song", "Song of Solomon", "song-of-solomon"),
    (23, "ISA", "Isa", "Isaiah", "isaiah"),
    (24, "JER", "Jer", "Jeremiah", "jeremiah"),
    (25, "LAM", "Lam", "Lamentations", "lamentations"),
    (26, "EZK", "Ezek", "Ezekiel", "ezekiel"),
    (27, "DAN", "Dan", "Daniel", "daniel"),
    (28, "HOS", "Hos", "Hosea", "hosea"),
    (29, "JOL", "Joel", "Joel", "joel"),
    (30, "AMO", "Amos", "Amos", "amos"),
    (31, "OBA", "Obad", "Obadiah", "obadiah"),
    (32, "JON", "Jonah", "Jonah", "jonah"),
    (33, "MIC", "Mic", "Micah", "micah"),
    (34, "NAM", "Nah", "Nahum", "nahum"),
    (35, "HAB", "Hab", "Habakkuk", "habakkuk"),
    (36, "ZEP", "Zeph", "Zephaniah", "zephaniah"),
    (37, "HAG", "Hag", "Haggai", "haggai"),
    (38, "ZEC", "Zech", "Zechariah", "zechariah"),
    (39, "MAL", "Mal", "Malachi", "malachi"),
    (40, "MAT", "Matt", "Matthew", "matthew"),
    (41, "MRK", "Mark", "Mark", "mark"),
    (42, "LUK", "Luke", "Luke", "luke"),
    (43, "JHN", "John", "John", "john"),
    (44, "ACT", "Acts", "Acts", "acts"),
    (45, "ROM", "Rom", "Romans", "romans"),
    (46, "1CO", "1Cor", "1 Corinthians", "1-corinthians"),
    (47, "2CO", "2Cor", "2 Corinthians", "2-corinthians"),
    (48, "GAL", "Gal", "Galatians", "galatians"),
    (49, "EPH", "Eph", "Ephesians", "ephesians"),
    (50, "PHP", "Phil", "Philippians", "philippians"),
    (51, "COL", "Col", "Colossians", "colossians"),
    (52, "1TH", "1Thess", "1 Thessalonians", "1-thessalonians"),
    (53, "2TH", "2Thess", "2 Thessalonians", "2-thessalonians"),
    (54, "1TI", "1Tim", "1 Timothy", "1-timothy"),
    (55, "2TI", "2Tim", "2 Timothy", "2-timothy"),
    (56, "TIT", "Titus", "Titus", "titus"),
    (57, "PHM", "Phlm", "Philemon", "philemon"),
    (58, "HEB", "Heb", "Hebrews", "hebrews"),
    (59, "JAS", "Jas", "James", "james"),
    (60, "1PE", "1Pet", "1 Peter", "1-peter"),
    (61, "2PE", "2Pet", "2 Peter", "2-peter"),
    (62, "1JN", "1John", "1 John", "1-john"),
    (63, "2JN", "2John", "2 John", "2-john"),
    (64, "3JN", "3John", "3 John", "3-john"),
    (65, "JUD", "Jude", "Jude", "jude"),
    (66, "REV", "Rev", "Revelation", "revelation"),
]

USFX_TO_BOOK = {code: (num, osis, name, slug) for num, code, osis, name, slug in CANONICAL_BOOKS}

# Deterministic KJV archaic spelling -> Webster's 1828 headword fallback map
KJV_WEBSTER_FALLBACK = {
    "SHEW": "SHOW",
    "SHEWED": "SHOW",
    "SHEWEST": "SHOW",
    "SHEWETH": "SHOW",
    "SHEWING": "SHOW",
    "SHEWN": "SHOW",
    "BASON": "BASIN",
    "BASONS": "BASIN",
    "MUSICK": "MUSIC",
    "PUBLICK": "PUBLIC",
    "PHYSICK": "PHYSIC",
    "TRAFFICK": "TRAFFIC",
    "MAGICK": "MAGIC",
    "LUNATICK": "LUNATIC",
    "HERETICK": "HERETIC",
    "STEDFAST": "STEADFAST",
    "STEDFASTLY": "STEADFASTLY",
    "STEDFASTNESS": "STEADFASTNESS",
    "THOROW": "THROUGH",
    "THOROWLY": "THOROUGHLY",
    "SITH": "SINCE",
    "WOT": "WIT",
    "WOTTETH": "WIT",
    "WIST": "WIT",
    "SAITH": "SAY",
    "SAYEST": "SAY",
    "DOETH": "DO",
    "DOEST": "DO",
    "DOST": "DO",
    "DOTH": "DO",
    "HAST": "HAVE",
    "HATH": "HAVE",
    "SHALT": "SHALL",
    "WILT": "WILL",
    "ART": "BE",
    "WAST": "BE",
    "WERT": "BE",
    "GOETH": "GO",
    "GOEST": "GO",
    "COMETH": "COME",
    "COMEST": "COME",
    "LIETH": "LIE",
    "LIEST": "LIE",
    "DIETH": "DIE",
    "DIEST": "DIE",
    "FLEETH": "FLEE",
    "SEETH": "SEE",
    "SEEST": "SEE",
    "LOVEST": "LOVE",
    "LOVETH": "LOVE",
    "SPUE": "SPEW",
    "SPUED": "SPEW",
    "SPUETH": "SPEW",
    "VAIL": "VEIL",
    "VAILS": "VEIL",
    "JUBILE": "JUBILEE",
    "CHUSE": "CHOOSE",
    "CHUSEST": "CHOOSE",
    "CHUSETH": "CHOOSE",
    "ENQUIRE": "INQUIRE",
    "ENQUIRED": "INQUIRE",
    "ENQUIREST": "INQUIRE",
    "ENQUIRETH": "INQUIRE",
    "ENQUIRING": "INQUIRE",
    "ENQUIRY": "INQUIRY",
    "INTREAT": "ENTREAT",
    "INTREATED": "ENTREAT",
    "INTREATY": "ENTREATY",
    "ENSAMPLE": "EXAMPLE",
    "ENSAMPLES": "EXAMPLE",
    "PLOUGH": "PLOW",
    "PLOUGHED": "PLOW",
    "PLOUGHETH": "PLOW",
    "PLOUGHING": "PLOW",
    "PLOUGHMAN": "PLOWMAN",
    "PLOUGHMEN": "PLOWMAN",
    "PLOUGHSHARES": "PLOWSHARE",
    "AXE": "AX",
    "AXES": "AX",
    "FULFIL": "FULFILL",
    "FULFILLED": "FULFILL",
    "FULFILLING": "FULFILL",
    "SKILFUL": "SKILLFUL",
    "SKILFULLY": "SKILLFULLY",
    "SKILFULNESS": "SKILLFULNESS",
    "WILFUL": "WILLFUL",
    "WILFULLY": "WILLFULLY",
    "WOOLLEN": "WOOLEN",
    "COUNSELLOR": "COUNSELOR",
    "COUNSELLORS": "COUNSELOR",
    "TRAVELLER": "TRAVELER",
    "TRAVELLERS": "TRAVELER",
    "SAVIOUR": "SAVIOR",
    "SAVIOURS": "SAVIOR",
    "LABOUR": "LABOR",
    "LABOURED": "LABOR",
    "LABOURER": "LABORER",
    "LABOURERS": "LABORER",
    "LABOURETH": "LABOR",
    "LABOURING": "LABOR",
    "LABOURS": "LABOR",
    "HONOUR": "HONOR",
    "HONOURABLE": "HONORABLE",
    "HONOURED": "HONOR",
    "HONOUREST": "HONOR",
    "HONOURETH": "HONOR",
    "HONOURS": "HONOR",
    "FAVOUR": "FAVOR",
    "FAVOURABLE": "FAVORABLE",
    "FAVOURED": "FAVOR",
    "FAVOURETH": "FAVOR",
    "FAVOURS": "FAVOR",
    "COLOUR": "COLOR",
    "COLOURED": "COLOR",
    "COLOURS": "COLOR",
    "ODOUR": "ODOR",
    "ODOURS": "ODOR",
    "VAPOUR": "VAPOR",
    "VAPOURS": "VAPOR",
    "ARMOUR": "ARMOR",
    "ARMOURY": "ARMORY",
    "NEIGHBOUR": "NEIGHBOR",
    "NEIGHBOURS": "NEIGHBOR",
    "SUCCOUR": "SUCCOR",
    "SUCCOURED": "SUCCOR",
    "SAVOUR": "SAVOR",
    "SAVOURS": "SAVOR",
    "SAVOURY": "SAVORY",
    "FLOUR": "FLOUR",
    "SURETISHIP": "SURETYSHIP",
    "HOUGHED": "HOUGH",
    "STANCHED": "STAUNCH",
    "BRAIN": "BRAIN",
    "CARCASE": "CARCASS",
    "CARCASES": "CARCASS",
    "MARVELLOUS": "MARVELOUS",
    "MARVELLOUSLY": "MARVELOUSLY",
    "CHARIOT": "CHARIOT",
    "PHARAOH'S": "PHARAOH",
    "GOD'S": "GOD",
    "LORD'S": "LORD",
}

# Curated core theological terms guaranteed to be flagged is_major_biblical_term = 1
CURATED_THEOLOGICAL_TERMS = [
    "Light", "Darkness", "Creation", "Sin", "Grace", "Covenant", "Altar", "Sacrifice",
    "Faith", "Love", "Mercy", "Truth", "Law", "Atonement", "Redemption", "Propitiation",
    "Sanctification", "Justification", "Salvation", "Righteousness", "Repentance",
    "Regeneration", "Forgiveness", "Blood", "Lamb", "Cross", "Gospel", "Spirit",
    "Holy Ghost", "Resurrection", "Messiah", "Christ", "Saviour", "Redeemer",
    "Kingdom of God", "Kingdom of heaven", "Son of God", "Son of man", "Lamb of God",
    "Word of God", "Eternal life", "Everlasting life", "Prayer", "Worship", "Praise",
    "Hope", "Peace", "Joy", "Wisdom", "Holiness", "Glory", "Judgment", "Wrath",
    "Heaven", "Hell", "Angel", "Satan", "Devil", "Baptism", "Church", "Apostle",
    "Prophet", "Priest", "Temple", "Tabernacle", "Sabbath", "Passover", "Circumcision",
    "Promise", "Blessing", "Curse", "Obedience", "Humility", "Patience", "Charity",
    "Election", "Predestination", "Adoption", "Reconciliation", "Intercession",
    "Incarnation", "Conscience", "Temptation", "Trial", "Tribulation", "Perseverance",
]

# Word tokenizer preserving hyphenated KJV words (loving-kindness) and apostrophes (God's / God’s)
WORD_TOKEN_RE = re.compile(r"[A-Za-z]+(?:[-'\u2019][A-Za-z]+)*")
STRONGS_ID_RE = re.compile(r"([HG])0*(\d+)")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def normalize_strongs_id(raw_code: str) -> str | None:
    m = STRONGS_ID_RE.search(raw_code.strip())
    if not m:
        return None
    return f"{m.group(1)}{int(m.group(2))}"


# ---------------------------------------------------------------------------
# 1. Parse KJV Bible with Strong's Tags (USFX XML)
# ---------------------------------------------------------------------------
def parse_kjv_usfx(xml_path: Path) -> tuple[list[dict], dict[str, int], dict[str, int]]:
    """
    Parse eBible.org eng-kjv2006_usfx.xml in strict canonical order (Gen.1.1 -> Rev.22.21).
    Returns:
      - verses: list of 31,102 verse dicts
      - strongs_first_verse: dict[strongs_id -> first verse_id]
      - strongs_occurrences: dict[strongs_id -> total <w> tag count]
    """
    raw_xml = xml_path.read_text(encoding="utf-8")

    # Split per book to guarantee strict canonical ordering
    book_blocks = {}
    for bm in re.finditer(r'<book id="([^"]+)">(.*?)</book>', raw_xml, re.S):
        book_blocks[bm.group(1)] = bm.group(2)

    verse_re = re.compile(r'<v\s+[^>]*bcv="([^"]+)"[^>]*/>(.*?)(?=<ve\s*/>)', re.S)
    footnote_re = re.compile(r"<f\b[^>]*>.*?</f>", re.S)
    w_tag_re = re.compile(r'<w\s+[^>]*s="([^"]+)"[^>]*>(.*?)</w>', re.S)
    any_tag_re = re.compile(r"<[^>]+>")

    verses: list[dict] = []
    strongs_first_verse: dict[str, int] = {}
    strongs_occurrences: dict[str, int] = defaultdict(int)
    verse_id = 0

    for book_num, usfx_code, osis_code, book_name, _slug in CANONICAL_BOOKS:
        block = book_blocks.get(usfx_code)
        if not block:
            raise RuntimeError(f"Missing canonical book {usfx_code} ({book_name}) in USFX XML")

        for vm in verse_re.finditer(block):
            bcv = vm.group(1)
            body = vm.group(2)
            parts = bcv.split(".")
            if len(parts) != 3 or parts[0] != usfx_code:
                raise RuntimeError(f"Unexpected bcv={bcv} inside book {usfx_code}")
            chap = int(parts[1])
            vnum = int(parts[2])
            verse_id += 1
            osis_ref = f"{osis_code}.{chap}.{vnum}"

            # Strip translator footnotes <f>...</f>
            clean_xml = footnote_re.sub("", body)

            # Build clean plain KJV text (preserve words & punctuation; strip pilcrow & tags)
            plain = html.unescape(any_tag_re.sub("", clean_xml))
            plain = plain.replace("\u00b6", "")  # pilcrow ¶
            plain = re.sub(r"\s+", " ", plain).strip()
            # Clean any space accidentally placed before punctuation
            plain = re.sub(r"\s+([,.;:?!])", r"\1", plain)

            # Extract ordered tokens with exact per-word Strong's tags
            tokens: list[dict] = []
            pos = 0
            for wm in w_tag_re.finditer(clean_xml):
                # 1. Untagged text before this <w> tag
                before_text = html.unescape(any_tag_re.sub("", clean_xml[pos:wm.start()]))
                for tok in WORD_TOKEN_RE.findall(before_text):
                    tokens.append({"word": tok, "strongs": []})

                # 2. Tagged <w s="...">...</w>
                sid = normalize_strongs_id(wm.group(1))
                s_list = [sid] if sid else []
                if sid:
                    strongs_occurrences[sid] += 1
                    if sid not in strongs_first_verse:
                        strongs_first_verse[sid] = verse_id

                inner_text = html.unescape(any_tag_re.sub("", wm.group(2)))
                inner_words = WORD_TOKEN_RE.findall(inner_text)
                for tok in inner_words:
                    tokens.append({"word": tok, "strongs": s_list})

                pos = wm.end()

            # Trailing untagged text after last <w>
            after_text = html.unescape(any_tag_re.sub("", clean_xml[pos:]))
            for tok in WORD_TOKEN_RE.findall(after_text):
                tokens.append({"word": tok, "strongs": []})

            verses.append(
                {
                    "verse_id": verse_id,
                    "book_num": book_num,
                    "book_name": book_name,
                    "chapter": chap,
                    "verse": vnum,
                    "osis_ref": osis_ref,
                    "kjv_text": plain,
                    "tokens": tokens,
                }
            )

    if len(verses) != 31102:
        raise RuntimeError(f"Expected 31,102 canonical KJV verses, got {len(verses)}")

    return verses, strongs_first_verse, dict(strongs_occurrences)


# ---------------------------------------------------------------------------
# 2. Parse Strong's Hebrew, Aramaic & Greek Lexicons
# ---------------------------------------------------------------------------
def parse_strongs_lexicons(
    heb_js_path: Path,
    heb_xml_path: Path,
    grk_js_path: Path,
    grk_xml_path: Path,
    strongs_first_verse: dict[str, int],
    strongs_occurrences: dict[str, int],
) -> list[dict]:
    # Identify Aramaic entries strictly from StrongHebrewG.xml xml:lang="arc"
    aramaic_ids: set[str] = set()
    heb_root = ET.parse(heb_xml_path).getroot()
    ns = {"osis": "http://www.bibletechnologies.net/2003/OSIS/namespace"}
    for div in heb_root.findall(".//osis:div[@type='entry']", ns):
        n = div.attrib.get("n")
        w = div.find("osis:w", ns)
        if n and w is not None and w.attrib.get("{http://www.w3.org/XML/1998/namespace}lang") == "arc":
            aramaic_ids.add(f"H{int(n)}")

    # Extract Greek pronunciations strictly from strongsgreek.xml
    greek_prons: dict[str, str] = {}
    grk_root = ET.parse(grk_xml_path).getroot()
    for ent in grk_root.findall(".//entry"):
        sid_txt = ent.findtext("strongs")
        pron_el = ent.find("pronunciation")
        if sid_txt and pron_el is not None:
            p = (pron_el.attrib.get("strongs") or "").strip()
            if p:
                greek_prons[f"G{int(sid_txt)}"] = p

    entries: list[dict] = []

    # Hebrew & Aramaic (H1..H8674)
    heb_raw = heb_js_path.read_text(encoding="utf-8")
    heb_dict = json.loads(heb_raw[heb_raw.index("{"):heb_raw.rindex("}") + 1])
    for key in sorted(heb_dict.keys(), key=lambda k: int(k[1:])):
        rec = heb_dict[key]
        sid = f"H{int(key[1:])}"
        entries.append(
            {
                "strongs_id": sid,
                "language": "Aramaic" if sid in aramaic_ids else "Hebrew",
                "lemma": (rec.get("lemma") or "").strip(),
                "transliteration": (rec.get("xlit") or "").strip(),
                "pronunciation": (rec.get("pron") or "").strip(),
                "strongs_def": (rec.get("strongs_def") or "").strip(),
                "kjv_usage": (rec.get("kjv_def") or "").strip(),
                "total_occurrences": strongs_occurrences.get(sid, 0),
                "first_mention_verse_id": strongs_first_verse.get(sid),
            }
        )

    # Greek (G1..G5624)
    grk_raw = grk_js_path.read_text(encoding="utf-8")
    grk_dict = json.loads(grk_raw[grk_raw.index("{"):grk_raw.rindex("}") + 1])
    for key in sorted(grk_dict.keys(), key=lambda k: int(k[1:])):
        rec = grk_dict[key]
        sid = f"G{int(key[1:])}"
        entries.append(
            {
                "strongs_id": sid,
                "language": "Greek",
                "lemma": (rec.get("lemma") or "").strip(),
                "transliteration": (rec.get("translit") or "").strip(),
                "pronunciation": greek_prons.get(sid, ""),
                "strongs_def": (rec.get("strongs_def") or "").strip(),
                "kjv_usage": (rec.get("kjv_def") or "").strip(),
                "total_occurrences": strongs_occurrences.get(sid, 0),
                "first_mention_verse_id": strongs_first_verse.get(sid),
            }
        )

    return entries


# ---------------------------------------------------------------------------
# 3. Parse Noah Webster's 1828 Dictionary (verbatim, deduplicated)
# ---------------------------------------------------------------------------
WEBSTER_HEAD_RE = re.compile(r"(?m)^([A-Z][A-Z0-9' -]{0,44}),\s+")
WEBSTER_POS_RE = re.compile(
    r"^(?:"
    r"v\.t\.\s+or\s+i\.|v\.i\.\s+or\s+t\.|v\.t\.|v\.i\.|v\. t\.|v\. i\.|"
    r"n\.\s*plu\.|n\.\s*pl\.|n\.|a\.\s+or\s+n\.|a\.\s+or\s+adv\.|a\.|adv\.|"
    r"prep\.|conj\.|pron\.|interj\.|ppr\.|pp\.|pret\.|part\.|pl\."
    r")\s*",
    re.I,
)


def _strip_repeated_headword_markers(text: str, headword: str) -> str:
    """
    Remove ONLY the synthetic paragraph-delimiter marker `   HEADWORD.` emitted by the
    digitized 1828 dump between sub-paragraphs of multi-sense entries, preserving 100%
    of Webster's verbatim words, spelling, punctuation, and scripture citations.
    """
    esc = re.escape(headword)
    # Remove markers like "   FAITH.\n" or "\nFAITH.\n" or trailing "   FAITH."
    cleaned = re.sub(rf"(?:\s{{2,}}|\n){esc}\.(?=\s|\n|$)", "\n", text)
    cleaned = re.sub(rf"(?m)^{esc}\.\s*", "", cleaned)
    return cleaned.strip()


def _split_webster_definitions(body: str) -> list[str]:
    if not body:
        return []
    # Split numbered senses like "1. ...", "2. ...", keeping verbatim text
    # Only split on sequential sense numbers at start of text or after newline/whitespace
    parts = re.split(r"(?:^|\n)\s*(?=\d{1,2}\.\s+)", body)
    defs: list[str] = []
    for p in parts:
        # Collapse line-wrap newlines inside a single definition into single spaces
        norm = re.sub(r"[ \t]*\n[ \t]*", " ", p).strip()
        norm = re.sub(r"[ \t]{2,}", " ", norm)
        if norm:
            defs.append(norm)
    return defs


def parse_webster_1828(txt_path: Path) -> list[dict]:
    raw = txt_path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n")
    matches = list(WEBSTER_HEAD_RE.finditer(raw))

    # Deduplicate (headword, part_of_speech) across the two passes in websters1828_cleaned.txt
    # keeping the fullest verbatim entry (with definitions & citations).
    best_by_key: dict[tuple[str, str], dict] = {}
    order: list[tuple[str, str]] = []

    for idx, m in enumerate(matches):
        display_word = m.group(1).strip()
        headword = re.sub(r"\s+", " ", display_word.upper())
        if not headword or len(headword) > 45:
            continue
        # Reject pure numbers or single punctuation artifacts
        if not any(ch.isalpha() for ch in headword):
            continue

        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw)
        rest = raw[start:end].strip()
        if not rest:
            continue

        # Parse part of speech
        pos = ""
        pm = WEBSTER_POS_RE.match(rest)
        if pm:
            pos = pm.group(0).strip()
            rest = rest[pm.end():].strip()

        # Strip optional pronunciation token before etymology bracket if present (e.g. "luv. [L. ...]")
        etymology = ""
        # Check for leading bracketed etymology (allowing a short pronunciation hint <= 28 chars before '[')
        eb = re.match(r"^([^.\[\n]{0,28}\.\s*)?\[([^\]]+)\]\s*", rest, re.S)
        if eb:
            etymology = re.sub(r"\s+", " ", eb.group(2)).strip()
            rest = rest[eb.end():].strip()

        rest_clean = _strip_repeated_headword_markers(rest, headword)
        definitions = _split_webster_definitions(rest_clean)

        # Skip empty header stubs (pass-1 entries that have no definitions when pass-2 has full defs)
        key = (headword, pos)
        candidate = {
            "headword": headword,
            "display_word": display_word,
            "part_of_speech": pos,
            "etymology": etymology,
            "definitions": definitions,
            "_score": (len(definitions), sum(len(d) for d in definitions), len(etymology)),
        }

        prev = best_by_key.get(key)
        if prev is None:
            best_by_key[key] = candidate
            order.append(key)
        elif candidate["_score"] > prev["_score"]:
            best_by_key[key] = candidate

    # Finalize entries (drop any completely empty definition stubs that have another entry with definitions)
    headwords_with_defs = {k[0] for k, v in best_by_key.items() if v["definitions"]}
    entries: list[dict] = []
    for key in order:
        rec = best_by_key[key]
        if not rec["definitions"] and rec["headword"] in headwords_with_defs:
            continue
        rec.pop("_score", None)
        entries.append(rec)

    return entries


# ---------------------------------------------------------------------------
# 4. Parse Easton's Illustrated Bible Dictionary (1897, CCEL ThML XML)
# ---------------------------------------------------------------------------
def parse_easton_1897(xml_path: Path) -> dict[str, dict]:
    """
    Parse CCEL ebd2.xml verbatim. Returns dict mapping lowercase normalized term ->
    {"display_term": ..., "summary": ...} preserving original spelling & punctuation.
    """
    raw = xml_path.read_text(encoding="utf-8", errors="replace")
    entry_re = re.compile(r"<term\b[^>]*>(.*?)</term>\s*<def\b[^>]*>(.*?)</def>", re.S)
    tag_re = re.compile(r"<[^>]+>")

    easton: dict[str, dict] = {}
    for m in entry_re.finditer(raw):
        term_raw = html.unescape(tag_re.sub("", m.group(1)))
        term_display = re.sub(r"\s+", " ", term_raw).strip()
        if not term_display:
            continue
        # Preserve paragraph breaks inside verbatim Easton definition
        def_body = re.sub(r"</p>\s*<p\b[^>]*>", "\n\n", m.group(2))
        def_plain = html.unescape(tag_re.sub("", def_body))
        # Normalize horizontal whitespace per paragraph without altering wording/punctuation
        paras = [re.sub(r"[ \t\r\n]+", " ", p).strip() for p in def_plain.split("\n\n")]
        summary = "\n\n".join(p for p in paras if p)
        if not summary:
            continue

        key = term_display.lower()
        if key not in easton or len(summary) > len(easton[key]["summary"]):
            easton[key] = {"display_term": term_display, "summary": summary}

    return easton


# ---------------------------------------------------------------------------
# 5. Deterministic Webster 1828 Cross-Linking Helper
# ---------------------------------------------------------------------------
def resolve_webster_headword(word_lower: str, webster_headwords: set[str]) -> str | None:
    u = word_lower.upper()
    if u in webster_headwords:
        return u

    if u in KJV_WEBSTER_FALLBACK and KJV_WEBSTER_FALLBACK[u] in webster_headwords:
        return KJV_WEBSTER_FALLBACK[u]

    # Possessive strip (God's -> GOD)
    if u.endswith("'S") and u[:-2] in webster_headwords:
        return u[:-2]

    # Hyphenated form without hyphen or space
    if "-" in u:
        no_hyph = u.replace("-", "")
        if no_hyph in webster_headwords:
            return no_hyph
        spaced = u.replace("-", " ")
        if spaced in webster_headwords:
            return spaced

    # Archaic KJV British -OUR -> -OR, -CK -> -C
    if "OUR" in u:
        us = u.replace("OUR", "OR")
        if us in webster_headwords:
            return us
    if u.endswith("CK") and u[:-1] in webster_headwords:
        return u[:-1]

    # Deterministic morphological fallbacks (-eth, -est, -ed, -ing, -ies, -es, -s)
    candidates: list[str] = []
    if u.endswith("IETH") and len(u) > 5:
        candidates.extend([u[:-4] + "Y", u[:-4] + "IE"])
    if u.endswith("IEST") and len(u) > 5:
        candidates.extend([u[:-4] + "Y", u[:-4] + "IE"])
    if u.endswith("ETH") and len(u) > 4:
        stem = u[:-3]
        candidates.extend([stem, stem + "E"])
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])
    if u.endswith("EST") and len(u) > 4:
        stem = u[:-3]
        candidates.extend([stem, stem + "E"])
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])
    if u.endswith("IED") and len(u) > 4:
        candidates.extend([u[:-3] + "Y", u[:-3] + "IE"])
    if u.endswith("ED") and len(u) > 3:
        stem = u[:-2]
        candidates.extend([stem, stem + "E"])
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])
    if u.endswith("ING") and len(u) > 4:
        stem = u[:-3]
        candidates.extend([stem, stem + "E"])
        if len(stem) >= 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])
    if u.endswith("IES") and len(u) > 4:
        candidates.append(u[:-3] + "Y")
    if u.endswith("ES") and len(u) > 3:
        candidates.extend([u[:-2], u[:-1]])
    if u.endswith("S") and len(u) > 2:
        candidates.append(u[:-1])

    for cand in candidates:
        if cand in webster_headwords:
            return cand
        if cand in KJV_WEBSTER_FALLBACK and KJV_WEBSTER_FALLBACK[cand] in webster_headwords:
            return KJV_WEBSTER_FALLBACK[cand]

    return None


def direct_inflections(word_lower: str) -> set[str]:
    """
    Generate ONLY direct grammatical inflections (plural / verb conjugations including KJV
    -eth / -est) for matching theological root terms (e.g., love -> lovest, loveth, loved,
    loves, loving; sin -> sins, sinned, sinnest, sinneth, sinning), WITHOUT crossing into
    separate derived adjectives (e.g., faith does NOT match faithful).
    """
    w = word_lower
    forms = {w}
    if not w.isalpha() or len(w) < 2:
        return forms
    if w.endswith("e"):
        stem = w[:-1]
        forms.update({w + "s", w + "d", w + "st", w + "th", stem + "ing"})
    elif w.endswith("y") and len(w) > 2 and w[-2] not in "aeiou":
        stem = w[:-1]
        forms.update({stem + "ies", stem + "ied", stem + "ieth", stem + "iest", w + "ing"})
    else:
        forms.update({w + "s", w + "es", w + "ed", w + "ing", w + "eth", w + "est"})
        # Doubled final consonant for short CVC words like sin -> sinned, sinneth
        if len(w) <= 5 and w[-1] in "bdfglmnprst" and len(w) >= 2 and w[-2] in "aeiou":
            c = w[-1]
            forms.update({w + c + "ed", w + c + "ing", w + c + "eth", w + c + "est"})
    return forms


# ---------------------------------------------------------------------------
# 6. Build First Mentions Index (Canonical Sequential Scan 1..31,102)
# ---------------------------------------------------------------------------
def build_first_mentions(
    verses: list[dict],
    strongs_entries: list[dict],
    webster_headwords: set[str],
    easton: dict[str, dict],
) -> tuple[list[dict], list[tuple[int, str]]]:
    """
    Sequentially scan verses 1..31,102 to produce:
      1. english_word first mentions (every unique KJV English word)
      2. strongs_lemma first mentions (every occurring H/G Strong's ID)
      3. theological_term first mentions (every Easton 1897 & curated theological term found in KJV)
    Returns (first_mentions_rows, strongs_junction_pairs).
    """
    verse_by_id = {v["verse_id"]: v for v in verses}
    strongs_by_id = {s["strongs_id"]: s for s in strongs_entries}
    curated_lower = {t.lower(): t for t in CURATED_THEOLOGICAL_TERMS}

    # --- Pass A: Canonical scan for every unique English word & Strong's first English word ---
    word_first: dict[str, dict] = {}
    word_counts: dict[str, int] = defaultdict(int)
    strongs_first_word: dict[str, str] = {}

    for v in verses:
        vid = v["verse_id"]
        for tok in v["tokens"]:
            w_orig = tok["word"]
            wl = w_orig.replace("\u2019", "'").lower()
            word_counts[wl] += 1
            if wl not in word_first:
                word_first[wl] = {
                    "display_term": w_orig,
                    "first_verse_id": vid,
                    "first_osis_ref": v["osis_ref"],
                    "first_verse_context": v["kjv_text"],
                    "strongs_in_first_verse": list(tok["strongs"]),
                }
            elif word_first[wl]["first_verse_id"] == vid:
                # Collect any additional Strong's IDs attached to the same English word in its first-mention verse
                for sid in tok["strongs"]:
                    if sid not in word_first[wl]["strongs_in_first_verse"]:
                        word_first[wl]["strongs_in_first_verse"].append(sid)

            for sid in tok["strongs"]:
                if sid not in strongs_first_word:
                    strongs_first_word[sid] = wl

    fm_rows: list[dict] = []
    junction_pairs: list[tuple[int, str]] = []  # (1-based row idx, strongs_id)

    def lookup_easton(term_l: str) -> str | None:
        if term_l in easton:
            return easton[term_l]["summary"]
        if term_l.endswith("s") and term_l[:-1] in easton:
            return easton[term_l[:-1]]["summary"]
        return None

    # 1. english_word rows (sorted by canonical first_verse_id, then term)
    for wl in sorted(word_first.keys(), key=lambda k: (word_first[k]["first_verse_id"], k)):
        info = word_first[wl]
        s_ids = info["strongs_in_first_verse"]
        primary_sid = s_ids[0] if s_ids else None
        easton_sum = lookup_easton(wl)
        is_major = 1 if (easton_sum is not None or wl in curated_lower) else 0
        row_idx = len(fm_rows) + 1
        fm_rows.append(
            {
                "id": row_idx,
                "term": wl,
                "display_term": info["display_term"],
                "term_type": "english_word",
                "strongs_id": primary_sid,
                "strongs_ids": s_ids,
                "webster_headword": resolve_webster_headword(wl, webster_headwords),
                "easton_summary": easton_sum,
                "is_major_biblical_term": is_major,
                "first_verse_id": info["first_verse_id"],
                "first_osis_ref": info["first_osis_ref"],
                "first_verse_context": info["first_verse_context"],
                "total_kjv_count": word_counts[wl],
            }
        )
        for sid in s_ids:
            junction_pairs.append((row_idx, sid))

    # 2. strongs_lemma rows (every occurring Strong's ID, sorted by first_verse_id, then ID)
    occurring_strongs = [s for s in strongs_entries if s["first_mention_verse_id"] is not None]
    occurring_strongs.sort(key=lambda s: (s["first_mention_verse_id"], s["strongs_id"][0], int(s["strongs_id"][1:])))
    for s in occurring_strongs:
        sid = s["strongs_id"]
        vid = s["first_mention_verse_id"]
        v = verse_by_id[vid]
        first_eng = strongs_first_word.get(sid, "")
        easton_sum = lookup_easton(first_eng) if first_eng else None
        is_major = 1 if (easton_sum is not None or first_eng in curated_lower) else 0
        row_idx = len(fm_rows) + 1
        display = f"{sid} ({s['lemma']})" if s["lemma"] else sid
        fm_rows.append(
            {
                "id": row_idx,
                "term": sid.lower(),
                "display_term": display,
                "term_type": "strongs_lemma",
                "strongs_id": sid,
                "strongs_ids": [sid],
                "webster_headword": resolve_webster_headword(first_eng, webster_headwords) if first_eng else None,
                "easton_summary": easton_sum,
                "is_major_biblical_term": is_major,
                "first_verse_id": vid,
                "first_osis_ref": v["osis_ref"],
                "first_verse_context": v["kjv_text"],
                "total_kjv_count": s["total_occurrences"],
            }
        )
        junction_pairs.append((row_idx, sid))

    # 3. theological_term rows (all Easton 1897 entries + curated theological terms)
    theo_terms: dict[str, tuple[str, str | None]] = {}
    for k, rec in easton.items():
        # Normalize single/multi-word Easton terms cleanly
        clean_k = re.sub(r"\s+", " ", k).strip()
        if clean_k and len(clean_k) >= 2:
            theo_terms[clean_k] = (rec["display_term"], rec["summary"])
    for k_low, disp in curated_lower.items():
        if k_low not in theo_terms:
            theo_terms[k_low] = (disp, easton[k_low]["summary"] if k_low in easton else None)

    # Precompute lowercase plain text for fast multi-word phrase scanning
    verses_lower = [(v["verse_id"], v["kjv_text"].lower()) for v in verses]
    multi_word_terms = [t for t in theo_terms if " " in t or "," in t]

    # Single-word theological terms: match earliest direct inflection in word_first
    theo_candidates: list[dict] = []
    for term_l, (disp, e_sum) in sorted(theo_terms.items()):
        if " " not in term_l and "," not in term_l:
            forms = direct_inflections(term_l)
            matched_forms = [f for f in forms if f in word_first]
            if not matched_forms:
                continue
            # Pick earliest canonical verse among direct inflections
            earliest_form = min(matched_forms, key=lambda f: (word_first[f]["first_verse_id"], f != term_l, f))
            info = word_first[earliest_form]
            total_cnt = sum(word_counts[f] for f in matched_forms)
            s_ids = info["strongs_in_first_verse"]
            theo_candidates.append(
                {
                    "term": term_l,
                    "display_term": disp,
                    "strongs_id": s_ids[0] if s_ids else None,
                    "strongs_ids": s_ids,
                    "webster_headword": resolve_webster_headword(term_l, webster_headwords),
                    "easton_summary": e_sum,
                    "first_verse_id": info["first_verse_id"],
                    "first_osis_ref": info["first_osis_ref"],
                    "first_verse_context": info["first_verse_context"],
                    "total_kjv_count": total_cnt,
                }
            )

    # Multi-word theological terms (e.g. "kingdom of god", "holy ghost", "lamb of god")
    for term_l in sorted(multi_word_terms):
        if "," in term_l:
            continue
        disp, e_sum = theo_terms[term_l]
        pat = re.compile(rf"\b{re.escape(term_l)}\b")
        first_vid = None
        total_cnt = 0
        for vid, vlow in verses_lower:
            if term_l in vlow:
                hits = len(pat.findall(vlow))
                if hits:
                    total_cnt += hits
                    if first_vid is None:
                        first_vid = vid
        if first_vid is None:
            continue
        v = verse_by_id[first_vid]
        # Gather Strong's IDs for tokens in that phrase within the first-mention verse
        phrase_words = set(WORD_TOKEN_RE.findall(term_l))
        s_ids: list[str] = []
        for tok in v["tokens"]:
            if tok["word"].replace("\u2019", "'").lower() in phrase_words:
                for sid in tok["strongs"]:
                    if sid not in s_ids:
                        s_ids.append(sid)
        theo_candidates.append(
            {
                "term": term_l,
                "display_term": disp,
                "strongs_id": s_ids[0] if s_ids else None,
                "strongs_ids": s_ids,
                "webster_headword": resolve_webster_headword(term_l, webster_headwords),
                "easton_summary": e_sum,
                "first_verse_id": first_vid,
                "first_osis_ref": v["osis_ref"],
                "first_verse_context": v["kjv_text"],
                "total_kjv_count": total_cnt,
            }
        )

    theo_candidates.sort(key=lambda c: (c["first_verse_id"], c["term"]))
    for c in theo_candidates:
        row_idx = len(fm_rows) + 1
        fm_rows.append(
            {
                "id": row_idx,
                "term": c["term"],
                "display_term": c["display_term"],
                "term_type": "theological_term",
                "strongs_id": c["strongs_id"],
                "strongs_ids": c["strongs_ids"],
                "webster_headword": c["webster_headword"],
                "easton_summary": c["easton_summary"],
                "is_major_biblical_term": 1,
                "first_verse_id": c["first_verse_id"],
                "first_osis_ref": c["first_osis_ref"],
                "first_verse_context": c["first_verse_context"],
                "total_kjv_count": c["total_kjv_count"],
            }
        )
        for sid in c["strongs_ids"]:
            junction_pairs.append((row_idx, sid))

    return fm_rows, junction_pairs


# ---------------------------------------------------------------------------
# 7. Write SQLite Database (build/biblical_reference.db)
# ---------------------------------------------------------------------------
def write_sqlite(
    db_path: Path,
    verses: list[dict],
    strongs_entries: list[dict],
    webster_entries: list[dict],
    fm_rows: list[dict],
    junction_pairs: list[tuple[int, str]],
) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = OFF;")
        conn.execute("PRAGMA synchronous = OFF;")

        conn.executescript(
            """
            CREATE TABLE verses (
                verse_id INTEGER PRIMARY KEY,
                book_num INTEGER NOT NULL,
                book_name TEXT NOT NULL,
                chapter INTEGER NOT NULL,
                verse INTEGER NOT NULL,
                osis_ref TEXT UNIQUE NOT NULL,
                kjv_text TEXT NOT NULL,
                kjv_tagged_json TEXT NOT NULL
            );

            CREATE TABLE strongs_lexicon (
                strongs_id TEXT PRIMARY KEY,
                language TEXT NOT NULL CHECK (language IN ('Hebrew', 'Aramaic', 'Greek')),
                lemma TEXT NOT NULL,
                transliteration TEXT NOT NULL,
                pronunciation TEXT NOT NULL,
                strongs_def TEXT NOT NULL,
                kjv_usage TEXT NOT NULL,
                total_occurrences INTEGER NOT NULL,
                first_mention_verse_id INTEGER REFERENCES verses(verse_id)
            );

            CREATE TABLE webster_1828 (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                headword TEXT NOT NULL,
                display_word TEXT NOT NULL,
                part_of_speech TEXT NOT NULL,
                etymology TEXT NOT NULL,
                definitions_json TEXT NOT NULL
            );

            CREATE TABLE first_mentions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                term TEXT NOT NULL,
                display_term TEXT NOT NULL,
                term_type TEXT NOT NULL CHECK (term_type IN ('english_word', 'strongs_lemma', 'theological_term')),
                strongs_id TEXT REFERENCES strongs_lexicon(strongs_id),
                webster_headword TEXT,
                easton_summary TEXT,
                is_major_biblical_term BOOLEAN NOT NULL,
                first_verse_id INTEGER NOT NULL REFERENCES verses(verse_id),
                first_osis_ref TEXT NOT NULL,
                first_verse_context TEXT NOT NULL,
                total_kjv_count INTEGER NOT NULL
            );

            CREATE TABLE first_mention_strongs (
                first_mention_id INTEGER NOT NULL REFERENCES first_mentions(id),
                strongs_id TEXT NOT NULL REFERENCES strongs_lexicon(strongs_id),
                PRIMARY KEY (first_mention_id, strongs_id)
            );
            """
        )

        # Insert verses
        conn.executemany(
            """
            INSERT INTO verses (verse_id, book_num, book_name, chapter, verse, osis_ref, kjv_text, kjv_tagged_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    v["verse_id"],
                    v["book_num"],
                    v["book_name"],
                    v["chapter"],
                    v["verse"],
                    v["osis_ref"],
                    v["kjv_text"],
                    json.dumps(v["tokens"], ensure_ascii=False, separators=(",", ":")),
                )
                for v in verses
            ],
        )

        # Insert strongs_lexicon
        conn.executemany(
            """
            INSERT INTO strongs_lexicon (
                strongs_id, language, lemma, transliteration, pronunciation,
                strongs_def, kjv_usage, total_occurrences, first_mention_verse_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    s["strongs_id"],
                    s["language"],
                    s["lemma"],
                    s["transliteration"],
                    s["pronunciation"],
                    s["strongs_def"],
                    s["kjv_usage"],
                    s["total_occurrences"],
                    s["first_mention_verse_id"],
                )
                for s in strongs_entries
            ],
        )

        # Insert webster_1828
        conn.executemany(
            """
            INSERT INTO webster_1828 (headword, display_word, part_of_speech, etymology, definitions_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            [
                (
                    w["headword"],
                    w["display_word"],
                    w["part_of_speech"],
                    w["etymology"],
                    json.dumps(w["definitions"], ensure_ascii=False),
                )
                for w in webster_entries
            ],
        )

        # Insert first_mentions
        conn.executemany(
            """
            INSERT INTO first_mentions (
                id, term, display_term, term_type, strongs_id, webster_headword,
                easton_summary, is_major_biblical_term, first_verse_id,
                first_osis_ref, first_verse_context, total_kjv_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    r["id"],
                    r["term"],
                    r["display_term"],
                    r["term_type"],
                    r["strongs_id"],
                    r["webster_headword"],
                    r["easton_summary"],
                    r["is_major_biblical_term"],
                    r["first_verse_id"],
                    r["first_osis_ref"],
                    r["first_verse_context"],
                    r["total_kjv_count"],
                )
                for r in fm_rows
            ],
        )

        # Insert junction pairs (deduplicated)
        valid_strongs = {s["strongs_id"] for s in strongs_entries}
        seen_pairs: set[tuple[int, str]] = set()
        clean_pairs = []
        for fid, sid in junction_pairs:
            if sid in valid_strongs and (fid, sid) not in seen_pairs:
                seen_pairs.add((fid, sid))
                clean_pairs.append((fid, sid))
        conn.executemany(
            "INSERT INTO first_mention_strongs (first_mention_id, strongs_id) VALUES (?, ?)",
            clean_pairs,
        )

        # Create query indexes
        conn.executescript(
            """
            CREATE INDEX idx_verses_book_chap ON verses(book_num, chapter, verse);
            CREATE INDEX idx_strongs_language ON strongs_lexicon(language);
            CREATE INDEX idx_strongs_first_verse ON strongs_lexicon(first_mention_verse_id);
            CREATE INDEX idx_webster_headword ON webster_1828(headword);
            CREATE INDEX idx_fm_term_type ON first_mentions(term_type, term);
            CREATE INDEX idx_fm_strongs ON first_mentions(strongs_id);
            CREATE INDEX idx_fm_webster ON first_mentions(webster_headword);
            CREATE INDEX idx_fm_major ON first_mentions(is_major_biblical_term, first_verse_id);
            CREATE INDEX idx_fm_first_verse ON first_mentions(first_verse_id);
            """
        )

        conn.commit()
        # Run SQLite integrity & foreign key checks before closing
        ic = conn.execute("PRAGMA integrity_check;").fetchone()[0]
        fk = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if ic != "ok":
            raise RuntimeError(f"SQLite integrity_check failed: {ic}")
        if fk:
            raise RuntimeError(f"SQLite foreign_key_check failed: {len(fk)} violations")
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# 8. Export Static JSON API Bundles & LICENSE.md (build/json/)
# ---------------------------------------------------------------------------
def write_json_compact(path: Path, payload: object) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    return {
        "file": str(path.relative_to(BUILD_DIR)).replace("\\", "/"),
        "bytes": path.stat().st_size,
        "sha256": sha256_file(path),
    }


def write_license_md(dest: Path, raw_manifest: dict) -> None:
    source_rows = []
    for s in raw_manifest.get("sources", []):
        source_rows.append(
            f"| {s['title']} | `{s['repository']}` | {s['license']} | `{s['sha256'][:16]}…` |"
        )
    sources_table = "\n".join(source_rows)

    content = f"""# Data Provenance & Open-Source / Public-Domain Licenses

This dataset (`build/biblical_reference.db` and `build/json/`) is generated programmatically
by `scripts/fetch_sources.py` and `scripts/build_db.py` with **zero LLM-generated text and
zero manual alterations** to the historical definitions or Scripture text.

## Included Source Datasets

| Dataset | Upstream Source / Commit | License | Raw SHA-256 (prefix) |
| --- | --- | --- | --- |
{sources_table}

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
"""
    dest.write_text(content, encoding="utf-8")


def export_json_bundles(
    verses: list[dict],
    strongs_entries: list[dict],
    webster_entries: list[dict],
    fm_rows: list[dict],
) -> dict:
    JSON_DIR.mkdir(parents=True, exist_ok=True)
    verse_osis = {v["verse_id"]: v["osis_ref"] for v in verses}
    bundles: list[dict] = []

    # 1. Per-book KJV + Strong's JSON files (66 files)
    books_meta = []
    by_book: dict[int, list[dict]] = defaultdict(list)
    for v in verses:
        by_book[v["book_num"]].append(v)

    for book_num, _usfx, osis_code, book_name, slug in CANONICAL_BOOKS:
        b_verses = by_book[book_num]
        fname = f"{book_num:02d}_{slug}.json"
        rec = write_json_compact(
            JSON_DIR / "verses_by_book" / fname,
            {
                "book_num": book_num,
                "osis": osis_code,
                "book_name": book_name,
                "verse_count": len(b_verses),
                "verses": [
                    {
                        "verse_id": v["verse_id"],
                        "chapter": v["chapter"],
                        "verse": v["verse"],
                        "osis_ref": v["osis_ref"],
                        "kjv_text": v["kjv_text"],
                        "tokens": v["tokens"],
                    }
                    for v in b_verses
                ],
            },
        )
        books_meta.append(
            {
                "book_num": book_num,
                "osis": osis_code,
                "book_name": book_name,
                "verse_count": len(b_verses),
                "file": f"verses_by_book/{fname}",
            }
        )
        bundles.append(rec)

    bundles.append(write_json_compact(JSON_DIR / "verses_by_book" / "index.json", {"books": books_meta}))

    # 2. Strong's Hebrew/Aramaic & Greek JSON bundles
    heb_out = {}
    grk_out = {}
    for s in strongs_entries:
        vid = s["first_mention_verse_id"]
        obj = {
            "language": s["language"],
            "lemma": s["lemma"],
            "transliteration": s["transliteration"],
            "pronunciation": s["pronunciation"],
            "strongs_def": s["strongs_def"],
            "kjv_usage": s["kjv_usage"],
            "total_occurrences": s["total_occurrences"],
            "first_mention_verse_id": vid,
            "first_mention_osis_ref": verse_osis.get(vid) if vid else None,
        }
        if s["strongs_id"].startswith("H"):
            heb_out[s["strongs_id"]] = obj
        else:
            grk_out[s["strongs_id"]] = obj

    bundles.append(write_json_compact(JSON_DIR / "strongs_hebrew.json", heb_out))
    bundles.append(write_json_compact(JSON_DIR / "strongs_greek.json", grk_out))

    # 3. Webster's 1828 alphabetically sharded JSON bundles (a.json .. z.json)
    shards: dict[str, dict[str, list[dict]]] = defaultdict(lambda: defaultdict(list))
    for w in webster_entries:
        first_ch = next((c.lower() for c in w["headword"] if c.isalpha()), "other")
        shards[first_ch][w["headword"]].append(
            {
                "display_word": w["display_word"],
                "part_of_speech": w["part_of_speech"],
                "etymology": w["etymology"],
                "definitions": w["definitions"],
            }
        )

    web_index = {}
    for letter in sorted(shards.keys()):
        shard_data = {hw: shards[letter][hw] for hw in sorted(shards[letter].keys())}
        rec = write_json_compact(JSON_DIR / "webster_1828" / f"{letter}.json", shard_data)
        bundles.append(rec)
        web_index[letter] = {
            "file": f"webster_1828/{letter}.json",
            "headwords": len(shard_data),
            "entries": sum(len(v) for v in shard_data.values()),
        }
    bundles.append(write_json_compact(JSON_DIR / "webster_1828" / "index.json", web_index))

    # 4. First Mentions JSON bundles
    def serialize_fm(r: dict) -> dict:
        return {
            "term": r["term"],
            "display_term": r["display_term"],
            "term_type": r["term_type"],
            "strongs_id": r["strongs_id"],
            "strongs_ids": r["strongs_ids"],
            "webster_headword": r["webster_headword"],
            "easton_summary": r["easton_summary"],
            "is_major_biblical_term": bool(r["is_major_biblical_term"]),
            "first_verse_id": r["first_verse_id"],
            "first_osis_ref": r["first_osis_ref"],
            "first_verse_context": r["first_verse_context"],
            "total_kjv_count": r["total_kjv_count"],
        }

    fm_major = [serialize_fm(r) for r in fm_rows if r["is_major_biblical_term"] == 1]
    fm_english = [serialize_fm(r) for r in fm_rows if r["term_type"] == "english_word"]
    fm_strongs = [serialize_fm(r) for r in fm_rows if r["term_type"] == "strongs_lemma"]
    fm_theo = [serialize_fm(r) for r in fm_rows if r["term_type"] == "theological_term"]

    bundles.append(write_json_compact(JSON_DIR / "first_mentions_major.json", fm_major))
    bundles.append(write_json_compact(JSON_DIR / "first_mentions_theological.json", fm_theo))
    bundles.append(write_json_compact(JSON_DIR / "first_mentions_english.json", fm_english))
    bundles.append(write_json_compact(JSON_DIR / "first_mentions_strongs.json", fm_strongs))

    # 5. LICENSE.md & build manifest
    raw_manifest_path = RAW_DIR / "MANIFEST.json"
    raw_manifest = json.loads(raw_manifest_path.read_text(encoding="utf-8")) if raw_manifest_path.exists() else {}
    write_license_md(JSON_DIR / "LICENSE.md", raw_manifest)

    build_manifest = {
        "schema_version": 1,
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "database": {
            "file": "biblical_reference.db",
            "bytes": DB_PATH.stat().st_size,
            "sha256": sha256_file(DB_PATH),
        },
        "counts": {
            "verses": len(verses),
            "strongs_total": len(strongs_entries),
            "strongs_hebrew": sum(1 for s in strongs_entries if s["language"] == "Hebrew"),
            "strongs_aramaic": sum(1 for s in strongs_entries if s["language"] == "Aramaic"),
            "strongs_greek": sum(1 for s in strongs_entries if s["language"] == "Greek"),
            "webster_entries": len(webster_entries),
            "webster_unique_headwords": len({w["headword"] for w in webster_entries}),
            "first_mentions_total": len(fm_rows),
            "first_mentions_english": len(fm_english),
            "first_mentions_strongs": len(fm_strongs),
            "first_mentions_theological": len(fm_theo),
            "first_mentions_major": len(fm_major),
        },
        "json_bundles_count": len(bundles),
        "raw_sources": raw_manifest.get("sources", []),
        "bundles": bundles,
    }
    (JSON_DIR / "manifest.json").write_text(json.dumps(build_manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return build_manifest


def main() -> int:
    t0 = time.perf_counter()
    required = [
        RAW_DIR / "eng-kjv2006_usfx.xml",
        RAW_DIR / "strongs-hebrew-dictionary.js",
        RAW_DIR / "StrongHebrewG.xml",
        RAW_DIR / "strongs-greek-dictionary.js",
        RAW_DIR / "strongsgreek.xml",
        RAW_DIR / "websters1828_cleaned.txt",
        RAW_DIR / "easton_ebd2.xml",
    ]
    missing = [str(p) for p in required if not p.exists()]
    if missing:
        print("Missing raw source files. Run `python scripts/fetch_sources.py` first:", missing, file=sys.stderr)
        return 1

    print("[1/5] Parsing KJV USFX XML with Strong's tags...")
    verses, strongs_first_verse, strongs_occurrences = parse_kjv_usfx(RAW_DIR / "eng-kjv2006_usfx.xml")
    print(f"      -> {len(verses):,} verses, {len(strongs_first_verse):,} distinct occurring Strong's IDs")

    print("[2/5] Parsing Strong's Hebrew, Aramaic & Greek lexicons...")
    strongs_entries = parse_strongs_lexicons(
        RAW_DIR / "strongs-hebrew-dictionary.js",
        RAW_DIR / "StrongHebrewG.xml",
        RAW_DIR / "strongs-greek-dictionary.js",
        RAW_DIR / "strongsgreek.xml",
        strongs_first_verse,
        strongs_occurrences,
    )
    print(f"      -> {len(strongs_entries):,} Strong's entries")

    print("[3/5] Parsing Noah Webster's 1828 Dictionary & Easton's 1897 Dictionary...")
    webster_entries = parse_webster_1828(RAW_DIR / "websters1828_cleaned.txt")
    webster_headwords = {w["headword"] for w in webster_entries}
    easton = parse_easton_1897(RAW_DIR / "easton_ebd2.xml")
    print(f"      -> {len(webster_entries):,} Webster 1828 entries ({len(webster_headwords):,} unique headwords), {len(easton):,} Easton 1897 entries")

    print("[4/5] Building deterministic First Mentions cross-linked index...")
    fm_rows, junction_pairs = build_first_mentions(verses, strongs_entries, webster_headwords, easton)
    print(f"      -> {len(fm_rows):,} first_mentions rows, {len(junction_pairs):,} Strong's link pairs")

    print("[5/5] Writing SQLite database & static JSON API bundles...")
    write_sqlite(DB_PATH, verses, strongs_entries, webster_entries, fm_rows, junction_pairs)
    manifest = export_json_bundles(verses, strongs_entries, webster_entries, fm_rows)

    elapsed = time.perf_counter() - t0
    print(f"\nBuild complete in {elapsed:.1f}s")
    print(f"  SQLite DB: {DB_PATH} ({DB_PATH.stat().st_size:,} bytes)")
    print(f"  JSON dir:  {JSON_DIR} ({manifest['json_bundles_count']} JSON bundles + LICENSE.md + manifest.json)")
    print("  Counts:", json.dumps(manifest["counts"], indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
