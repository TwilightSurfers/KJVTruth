#!/usr/bin/env python3
"""
build_carols.py - Reproducible open-source builder for web/data/carols.json.

Parses two verified, Distributed-Proofreaders scan-backed pre-1929 public-domain
Project Gutenberg print editions, preserves every verse verbatim, deduplicates
overlapping carols cleanly, and records full bibliographic provenance + SHA-256
checksums of the source texts.

Sources (100% Public Domain):
  1. Project Gutenberg EBook #72492:
     "Christmas Carols: Old English Carols for Christmas and Other Festivals"
     Edited by L. Edna Walter, harmonised by Lucy E. Broadwood (Macmillan, 1922).
  2. Project Gutenberg EBook #59263:
     "88 Favourite Carols and Hymns for Christmas"
     William Walker and Sons, Otley, Yorkshire (19th century print edition).
"""

import hashlib
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(ROOT, "web", "data", "carols.json")

SOURCES = {
    "pg72492": {
        "id": "pg72492",
        "ebook": 72492,
        "title": "Christmas Carols: Old English Carols for Christmas and Other Festivals",
        "editor": "L. Edna Walter & Lucy E. Broadwood",
        "publisher": "The Macmillan Company / A. & C. Black",
        "year": "1922",
        "url": "https://www.gutenberg.org/ebooks/72492",
        "rawUrl": "https://www.gutenberg.org/cache/epub/72492/pg72492.txt",
        "license": "Public Domain (Pre-1929 Print Edition)"
    },
    "pg59263": {
        "id": "pg59263",
        "ebook": 59263,
        "title": "88 Favourite Carols and Hymns for Christmas",
        "editor": "Anonymous (Distributed Proofreaders scan transcription)",
        "publisher": "William Walker and Sons, Otley, Yorkshire",
        "year": "19th c. (Pre-1929)",
        "url": "https://www.gutenberg.org/ebooks/59263",
        "rawUrl": "https://www.gutenberg.org/cache/epub/59263/pg59263.txt",
        "license": "Public Domain (Pre-1929 Print Edition)"
    }
}

# Verified duplicates across and within the two print editions:
# - Within pg59263: #41 duplicates #25 ("What good news the angels bring!");
#   #81 duplicates #44 ("How shall I meet my Saviour?").
# - Across pg72492 & pg59263: keep the titled, fuller 1922 print text in pg72492
#   and record both Project Gutenberg editions in `alsoIn`.
PG59263_INTERNAL_DUPES = {
    41: 25,
    81: 44
}

CROSS_DUPES_PG59263_TO_PG72492 = {
    7: "god-rest-you-merry-gentlemen",
    8: "the-seven-joys-of-mary",
    9: "a-virgin-most-pure",
    11: "the-moon-shines-bright",
    16: "the-wassail-song"
}


def slugify(text):
    s = text.lower()
    s = re.sub(r"[\u2019']", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "carol"


def fetch_or_read(src_id, cache_dir):
    path = os.path.join(cache_dir, f"{src_id}.txt")
    if os.path.exists(path):
        raw = open(path, "rb").read()
    else:
        os.makedirs(cache_dir, exist_ok=True)
        req = urllib.request.Request(
            SOURCES[src_id]["rawUrl"],
            headers={"User-Agent": "KJVTruth-OpenSource-CarolsBuilder/1.0"}
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
        with open(path, "wb") as f:
            f.write(raw)
    sha256 = hashlib.sha256(raw).hexdigest()
    text = raw.decode("utf-8-sig").replace("\r\r\n", "\n").replace("\r\n", "\n").replace("\r", "\n")
    return text, sha256


def clean_line(ln):
    # Preserve exact historical wording & punctuation; remove only PG _italic_ delimiters
    s = ln.strip()
    s = re.sub(r"_([^_\n]+)_", r"\1", s)
    return s


def parse_pg72492(text):
    start_marker = "Good King Wenceslas\n"
    end_marker = "*** END OF THE PROJECT GUTENBERG EBOOK"
    body = text[text.find(start_marker):text.find(end_marker)]
    # Remove Gutenberg print plate placeholders ([Illustration], [Music: ...])
    body = re.sub(r"\[(?:Illustration|Music)[^\]]*\]", "", body)
    lines = body.splitlines()

    # Flush-left title-case lines mark each carol in PG #72492
    starts = []
    for idx, ln in enumerate(lines):
        if ln and not ln.startswith(" ") and not ln.startswith("[") and not (ln.isupper() and len(ln) > 3):
            starts.append((idx, ln.strip()))

    parsed = []
    for j, (sidx, heading) in enumerate(starts):
        eidx = starts[j + 1][0] if j + 1 < len(starts) else len(lines)
        chunk = "\n".join(lines[sidx + 1:eidx]).strip("\n")

        notes = [m.strip() for m in re.findall(r"\[Footnote\s+[A-Z]+:\s*([^\]]+)\]", chunk)]
        chunk = re.sub(r"\[Footnote[^\]]+\]", "", chunk)
        title = heading.replace("[A]", "").strip()

        sub_lines = []
        body_lines = []
        started_body = False
        for ln in chunk.splitlines():
            st = ln.strip()
            if not started_body and st and st.isupper() and len(st) > 4:
                sub_lines.append(st.title().replace("’S", "’s"))
                continue
            if st:
                started_body = True
            body_lines.append(ln)

        stanzas = []
        for raw_st in re.split(r"\n\s*\n+", "\n".join(body_lines).strip("\n")):
            st_lines = [clean_line(l) for l in raw_st.splitlines() if l.strip()]
            if st_lines:
                stanzas.append(st_lines)

        # Unite the two halves of "The Wassail Song" (verses 1-4 & 5-8 printed across two pages)
        if title == "The Wassail Song" and parsed and parsed[-1]["title"] == "The Wassail Song":
            parsed[-1]["stanzas"].extend(stanzas)
            continue

        # Clean up King Pharaoh subtitle/heading
        carol_id = slugify(title)
        parsed.append({
            "id": carol_id,
            "title": title,
            "subtitle": " • ".join(sub_lines),
            "note": " ".join(notes),
            "sourceId": "pg72492",
            "sourceRef": "Old English Carols (1922), PG #72492",
            "alsoIn": [],
            "stanzas": stanzas
        })

    return parsed


def derive_title_from_first_line(line):
    t = clean_line(line)
    # Trim trailing punctuation except ! or ?
    t = re.sub(r"[,;:\u2014-]+$", "", t).strip()
    if len(t) > 64:
        cut = t[:64].rsplit(" ", 1)[0]
        t = re.sub(r"[,;:\u2014-]+$", "", cut).strip() + "…"
    return t


def parse_pg59263(text):
    body = text[text.find("CHRISTMAS HYMNS."):text.find("W. WALKER AND SONS,")]
    parts = re.split(r"\n\s+(\d+)\.\s*\n", body)
    parsed = []
    for i in range(1, len(parts), 2):
        num = int(parts[i])
        chunk = parts[i + 1].strip("\n")
        stanzas = []
        for raw_st in re.split(r"\n\s*\n+", chunk):
            st_lines = [clean_line(l) for l in raw_st.splitlines() if l.strip()]
            if st_lines:
                stanzas.append(st_lines)
        if not stanzas:
            continue
        title = derive_title_from_first_line(stanzas[0][0])
        parsed.append({
            "num": num,
            "id": f"hymn-{num:02d}-{slugify(title)[:40]}",
            "title": title,
            "subtitle": "",
            "note": "",
            "sourceId": "pg59263",
            "sourceRef": f"88 Favourite Carols & Hymns, No. {num} (PG #59263)",
            "alsoIn": [],
            "stanzas": stanzas
        })
    return parsed


def main():
    cache_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, ".cache", "gutenberg")
    t72492, sha72492 = fetch_or_read("pg72492", cache_dir)
    t59263, sha59263 = fetch_or_read("pg59263", cache_dir)

    SOURCES["pg72492"]["sha256"] = sha72492
    SOURCES["pg59263"]["sha256"] = sha59263

    c72492 = parse_pg72492(t72492)
    c59263 = parse_pg59263(t59263)

    by_id_72492 = {c["id"]: c for c in c72492}
    by_num_59263 = {c["num"]: c for c in c59263}

    deduped = list(c72492)
    removed_internal = 0
    removed_cross = 0

    for item in c59263:
        num = item["num"]
        if num in PG59263_INTERNAL_DUPES:
            kept_num = PG59263_INTERNAL_DUPES[num]
            if kept_num in by_num_59263:
                by_num_59263[kept_num]["alsoIn"].append(f"PG #59263 No. {num} (duplicate print entry)")
            removed_internal += 1
            continue
        if num in CROSS_DUPES_PG59263_TO_PG72492:
            target_id = CROSS_DUPES_PG59263_TO_PG72492[num]
            if target_id in by_id_72492:
                by_id_72492[target_id]["alsoIn"].append(f"88 Favourite Carols & Hymns, No. {num} (PG #59263)")
            removed_cross += 1
            continue
        rec = dict(item)
        rec.pop("num", None)
        deduped.append(rec)

    # Sort alphabetically by normalized title (ignoring leading articles for clean browsing)
    def sort_key(c):
        t = re.sub(r"^(?:the|a|an)\s+", "", c["title"].lower())
        t = re.sub(r"[^a-z0-9\s]", "", t)
        return (t, c["title"].lower())

    deduped.sort(key=sort_key)

    payload = {
        "schemaVersion": 1,
        "name": "Traditional Public-Domain Christmas Carols & Hymns",
        "license": "Public Domain (CC0 1.0 compilation of pre-1929 verified print editions)",
        "provenance": "Compiled verbatim from Distributed Proofreaders scan-backed Project Gutenberg editions with zero unauthorized lyrical modifications.",
        "stats": {
            "total": len(deduped),
            "fromPg72492": len(c72492),
            "fromPg59263": len(deduped) - len(c72492),
            "deduplicatedCross": removed_cross,
            "deduplicatedInternal": removed_internal
        },
        "sources": [SOURCES["pg72492"], SOURCES["pg59263"]],
        "carols": deduped
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Wrote {OUT_PATH}: {len(deduped)} unique carols/hymns "
          f"(pg72492={len(c72492)}, pg59263_unique={len(deduped)-len(c72492)}, "
          f"cross_deduped={removed_cross}, internal_deduped={removed_internal})")
    print(f"File size: {os.path.getsize(OUT_PATH):,} bytes")


if __name__ == "__main__":
    main()
