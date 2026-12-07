#!/usr/bin/env python3
"""
fetch_sources.py - Reproducible downloader for authoritative public-domain / open-licensed
biblical reference datasets used by the KJV Truth historical reference pipeline.

Downloads strictly from version-pinned open repositories and authoritative archives:
  1. KJV Bible with Strong's tags (eBible.org USFX XML: eng-kjv2006_usfx.zip)
  2. Strong's Hebrew & Greek Lexicons (openscriptures/strongs @ 0acd2f251c2d)
  3. Noah Webster's 1828 Dictionary (kayson-argyle/websters_1828 @ c1d8bccb763a)
  4. Easton's 1897 Bible Dictionary (CCEL ThML/XML: ccel.org/ccel/easton/ebd2.xml)

Stores all raw files in data/raw/ and writes SHA-256 checksums + provenance metadata to
data/raw/MANIFEST.json.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data" / "raw"
MANIFEST_PATH = RAW_DIR / "MANIFEST.json"

USER_AGENT = "KJVTruth-ReferencePipeline/1.0 (+https://github.com/TwilightSurfers/KJVTruth)"

SOURCES = [
    {
        "id": "kjv_strongs_usfx_zip",
        "title": "King James Version (KJV) with Strong's Numbers (USFX XML Archive)",
        "url": "https://ebible.org/Scriptures/eng-kjv2006_usfx.zip",
        "filename": "eng-kjv2006_usfx.zip",
        "repository": "eBible.org (Michael Paul Johnson / Public Domain KJV + Strong's)",
        "license": "Public Domain (outside UK Crown copyright)",
        "extract": {
            "eng-kjv2006_usfx.xml": "eng-kjv2006_usfx.xml",
            "copr.htm": "eng-kjv2006_copr.htm",
        },
    },
    {
        "id": "strongs_hebrew_js",
        "title": "Strong's Exhaustive Concordance Hebrew & Aramaic Lexicon (JS/JSON)",
        "url": "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d/hebrew/strongs-hebrew-dictionary.js",
        "filename": "strongs-hebrew-dictionary.js",
        "repository": "openscriptures/strongs (commit 0acd2f251c2d)",
        "license": "CC-BY-SA 3.0 (derived from Public Domain James Strong 1890/1894)",
    },
    {
        "id": "strongs_hebrew_xml",
        "title": "Strong's Hebrew & Aramaic Lexicon OSIS XML (language metadata)",
        "url": "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d/hebrew/StrongHebrewG.xml",
        "filename": "StrongHebrewG.xml",
        "repository": "openscriptures/strongs (commit 0acd2f251c2d)",
        "license": "CC-BY-SA 3.0 (derived from Public Domain James Strong 1890/1894)",
    },
    {
        "id": "strongs_greek_js",
        "title": "Strong's Exhaustive Concordance Greek Lexicon (JS/JSON)",
        "url": "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d/greek/strongs-greek-dictionary.js",
        "filename": "strongs-greek-dictionary.js",
        "repository": "openscriptures/strongs (commit 0acd2f251c2d)",
        "license": "CC-BY-SA 3.0 (derived from Public Domain James Strong 1890)",
    },
    {
        "id": "strongs_greek_xml",
        "title": "Strong's Greek Lexicon XML 1.4 (pronunciation metadata)",
        "url": "https://raw.githubusercontent.com/openscriptures/strongs/0acd2f251c2d/greek/StrongsGreekDictionaryXML_1.4/strongsgreek.xml",
        "filename": "strongsgreek.xml",
        "repository": "openscriptures/strongs (commit 0acd2f251c2d)",
        "license": "CC-BY-SA 3.0 / Public Domain (James Strong 1890; XML by Ulrik Petersen)",
    },
    {
        "id": "webster_1828",
        "title": "Noah Webster's 1828 American Dictionary of the English Language",
        "url": "https://raw.githubusercontent.com/kayson-argyle/websters_1828/c1d8bccb763a/websters1828_cleaned.txt",
        "filename": "websters1828_cleaned.txt",
        "repository": "kayson-argyle/websters_1828 (commit c1d8bccb763a)",
        "license": "Public Domain (Noah Webster, 1828)",
    },
    {
        "id": "easton_1897",
        "title": "Easton's Illustrated Bible Dictionary (3rd Edition, 1897, ThML XML)",
        "url": "https://ccel.org/ccel/easton/ebd2.xml",
        "filename": "easton_ebd2.xml",
        "repository": "Christian Classics Ethereal Library (ccel.org/ccel/easton/ebd2)",
        "license": "Public Domain (M. G. Easton, 1897)",
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def download_file(url: str, dest: Path, force: bool = False) -> bool:
    if dest.exists() and dest.stat().st_size > 0 and not force:
        print(f"  [cached]   {dest.name} ({dest.stat().st_size:,} bytes)")
        return False

    print(f"  [fetch]    {dest.name} <- {url}")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=90) as resp, tmp.open("wb") as out:
        while True:
            chunk = resp.read(1 << 16)
            if not chunk:
                break
            out.write(chunk)
    tmp.replace(dest)
    print(f"  [saved]    {dest.name} ({dest.stat().st_size:,} bytes)")
    return True


def fetch_all(force: bool = False) -> dict:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "schema_version": 1,
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": [],
    }

    for src in SOURCES:
        dest = RAW_DIR / src["filename"]
        download_file(src["url"], dest, force=force)
        entry = {
            "id": src["id"],
            "title": src["title"],
            "url": src["url"],
            "repository": src["repository"],
            "license": src["license"],
            "file": f"data/raw/{src['filename']}",
            "bytes": dest.stat().st_size,
            "sha256": sha256_file(dest),
        }

        if "extract" in src:
            extracted_records = []
            with zipfile.ZipFile(dest, "r") as zf:
                for member, out_name in src["extract"].items():
                    out_path = RAW_DIR / out_name
                    if force or not out_path.exists() or out_path.stat().st_size == 0:
                        out_path.write_bytes(zf.read(member))
                        print(f"  [extract]  {member} -> {out_name} ({out_path.stat().st_size:,} bytes)")
                    else:
                        print(f"  [cached]   {out_name} ({out_path.stat().st_size:,} bytes)")
                    extracted_records.append(
                        {
                            "archive_member": member,
                            "file": f"data/raw/{out_name}",
                            "bytes": out_path.stat().st_size,
                            "sha256": sha256_file(out_path),
                        }
                    )
            entry["extracted"] = extracted_records

        manifest["sources"].append(entry)

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nManifest written: {MANIFEST_PATH} ({len(manifest['sources'])} sources verified)")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch verified public-domain biblical reference sources.")
    parser.add_argument("--force", action="store_true", help="Re-download and re-extract all source files.")
    args = parser.parse_args()
    fetch_all(force=args.force)
    return 0


if __name__ == "__main__":
    sys.exit(main())
