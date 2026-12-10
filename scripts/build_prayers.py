#!/usr/bin/env python3
"""
build_prayers.py - Deterministic generator for web/data/prayers.json

Extracts 76 canonical recorded prayers directly and verbatim from the bundled
Pure Cambridge King James Bible (web/data/KJV.txt) with zero edits, zero
paraphrasing, and SHA-256 source verification.
"""

import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KJV_PATH = os.path.join(ROOT, "web", "data", "KJV.txt")
OUT_PATH = os.path.join(ROOT, "web", "data", "prayers.json")
EXPECTED_KJV_SHA256 = "fe59fc0c2e6452cfeec033fe9a177d8fa1633841e12d2417a203201c34775f75"

CATEGORIES = [
    {"id": "jesus",      "label": "Prayers of Jesus"},
    {"id": "apostles",   "label": "Apostles & Church"},
    {"id": "women",      "label": "Women of Faith"},
    {"id": "psalms",     "label": "Psalms"},
    {"id": "ot-leaders", "label": "Patriarchs & Kings"},
    {"id": "prophets",   "label": "Prophets"},
    {"id": "seekers",    "label": "Humble Cries"},
]

# Tuple format: (id, category, title, speaker, themes, book, chapter, start_v, end_v)
PRAYERS_SPEC = [
    # ---- 1. Prayers of Jesus (9) ----
    ("jesus-lords-prayer", "jesus", "The Lord's Prayer (Model Prayer)", "Jesus Christ",
     ["model prayer", "forgiveness", "provision", "deliverance", "kingdom"], "Matthew", 6, 9, 13),
    ("jesus-thanksgiving-father", "jesus", "Thanksgiving to the Father", "Jesus Christ",
     ["thanksgiving", "humility", "revelation", "sovereignty"], "Matthew", 11, 25, 26),
    ("jesus-lazarus-tomb", "jesus", "At the Tomb of Lazarus", "Jesus Christ",
     ["thanksgiving", "faith", "resurrection", "assurance"], "John", 11, 41, 42),
    ("jesus-glorify-thy-name", "jesus", "Father, Glorify Thy Name", "Jesus Christ",
     ["surrender", "glory", "troubled soul", "obedience"], "John", 12, 27, 28),
    ("jesus-high-priestly", "jesus", "The High Priestly Prayer", "Jesus Christ",
     ["unity", "sanctification", "protection", "love", "intercession"], "John", 17, 1, 26),
    ("jesus-gethsemane-cup", "jesus", "In the Garden of Gethsemane", "Jesus Christ",
     ["surrender", "god's will", "suffering", "obedience"], "Matthew", 26, 39, 39),
    ("jesus-gethsemane-will", "jesus", "Gethsemane: Not My Will, But Thine", "Jesus Christ",
     ["surrender", "god's will", "strength", "obedience"], "Luke", 22, 42, 42),
    ("jesus-cross-forgive", "jesus", "From the Cross: Father, Forgive Them", "Jesus Christ",
     ["forgiveness", "mercy", "enemies", "intercession"], "Luke", 23, 34, 34),
    ("jesus-cross-spirit", "jesus", "From the Cross: Commending His Spirit", "Jesus Christ",
     ["trust", "surrender", "peace", "death"], "Luke", 23, 46, 46),

    # ---- 2. Prayers of the Apostles & Early Church (16) ----
    ("apostles-choosing-matthias", "apostles", "Choosing an Apostle", "The Apostles",
     ["guidance", "discernment", "ministry", "wisdom"], "Acts", 1, 24, 25),
    ("church-boldness", "apostles", "Early Church Prayer for Boldness", "The Early Church",
     ["boldness", "persecution", "healing", "courage", "witness"], "Acts", 4, 24, 30),
    ("stephen-dying-prayer", "apostles", "Stephen's Dying Prayer", "Stephen",
     ["forgiveness", "martyrdom", "mercy", "trust"], "Acts", 7, 59, 60),
    ("paul-israel-salvation", "apostles", "Paul's Prayer for Israel's Salvation", "Apostle Paul",
     ["salvation", "intercession", "compassion"], "Romans", 10, 1, 1),
    ("paul-unity-patience", "apostles", "Paul's Prayer for Unity & Patience", "Apostle Paul",
     ["unity", "patience", "comfort", "glory"], "Romans", 15, 5, 6),
    ("paul-god-of-hope", "apostles", "Paul's Blessing of Joy & Peace", "Apostle Paul",
     ["hope", "joy", "peace", "holy ghost"], "Romans", 15, 13, 13),
    ("paul-ephesians-wisdom", "apostles", "For Spiritual Wisdom & Revelation", "Apostle Paul",
     ["wisdom", "revelation", "hope", "power"], "Ephesians", 1, 17, 19),
    ("paul-ephesians-strength", "apostles", "For Inner Strength & Christ's Love", "Apostle Paul",
     ["strength", "love", "faith", "fullness", "praise"], "Ephesians", 3, 14, 21),
    ("paul-philippians-love", "apostles", "For Abounding Love & Discernment", "Apostle Paul",
     ["love", "knowledge", "discernment", "righteousness"], "Philippians", 1, 9, 11),
    ("paul-colossians-will", "apostles", "For Knowledge of God's Will", "Apostle Paul",
     ["god's will", "wisdom", "strength", "patience", "thanksgiving"], "Colossians", 1, 9, 12),
    ("paul-1thess-holiness", "apostles", "To Increase in Love & Holiness", "Apostle Paul",
     ["love", "holiness", "guidance", "steadfastness"], "1 Thessalonians", 3, 11, 13),
    ("paul-1thess-sanctified", "apostles", "Sanctified Wholly", "Apostle Paul",
     ["sanctification", "peace", "faithfulness", "blameless"], "1 Thessalonians", 5, 23, 24),
    ("paul-2thess-comfort", "apostles", "Everlasting Consolation & Good Hope", "Apostle Paul",
     ["comfort", "hope", "grace", "good works"], "2 Thessalonians", 2, 16, 17),
    ("hebrews-benediction", "apostles", "Equipped to Do His Will", "Author of Hebrews",
     ["peace", "obedience", "god's will", "blessing"], "Hebrews", 13, 20, 21),
    ("jude-doxology", "apostles", "Jude's Prayer of Keeping & Praise", "Jude",
     ["protection", "perseverance", "joy", "praise"], "Jude", 1, 24, 25),
    ("john-come-lord-jesus", "apostles", "Even So, Come, Lord Jesus", "Apostle John",
     ["second coming", "hope", "expectation"], "Revelation", 22, 20, 20),

    # ---- 3. Women of Faith Prayers (7) ----
    ("women-hagar", "women", "Hagar: Thou God Seest Me", "Hagar",
     ["distress", "comfort", "god sees", "wilderness"], "Genesis", 16, 13, 13),
    ("women-miriam", "women", "Miriam's Song of Praise", "Miriam",
     ["praise", "deliverance", "victory"], "Exodus", 15, 21, 21),
    ("women-deborah", "women", "Deborah's Song of Praise", "Deborah",
     ["praise", "deliverance", "courage", "thanksgiving"], "Judges", 5, 2, 3),
    ("women-hannah-vow", "women", "Hannah's Prayer for a Child", "Hannah",
     ["affliction", "family", "surrender", "dedication"], "1 Samuel", 1, 11, 11),
    ("women-hannah-rejoicing", "women", "Hannah's Prayer of Rejoicing", "Hannah",
     ["thanksgiving", "salvation", "holiness", "sovereignty"], "1 Samuel", 2, 1, 10),
    ("women-mary-magnificat", "women", "Mary's Song of Praise (Magnificat)", "Mary",
     ["praise", "humility", "mercy", "salvation", "faithfulness"], "Luke", 1, 46, 55),
    ("women-canaan-mercy", "women", "The Woman of Canaan's Cry for Mercy", "Woman of Canaan",
     ["mercy", "healing", "persistent faith", "family"], "Matthew", 15, 22, 28),

    # ---- 4. Prayers of the Psalms (8) ----
    ("psalm-23-shepherd", "psalms", "The LORD Is My Shepherd", "King David",
     ["comfort", "guidance", "protection", "trust", "peace"], "Psalm", 23, 1, 6),
    ("psalm-25-guide-me", "psalms", "Guide Me in Thy Truth", "King David",
     ["guidance", "truth", "mercy", "forgiveness", "trust"], "Psalm", 25, 1, 7),
    ("psalm-51-clean-heart", "psalms", "Create in Me a Clean Heart", "King David",
     ["repentance", "forgiveness", "renewal", "mercy", "joy"], "Psalm", 51, 1, 12),
    ("psalm-63-thirst", "psalms", "My Soul Thirsteth for Thee", "King David",
     ["longing for god", "praise", "trust", "morning"], "Psalm", 63, 1, 8),
    ("psalm-86-incline-ear", "psalms", "Incline Thine Ear, O LORD", "King David",
     ["trouble", "mercy", "guidance", "undivided heart"], "Psalm", 86, 1, 12),
    ("psalm-90-moses", "psalms", "A Prayer of Moses the Man of God", "Moses",
     ["wisdom", "eternity", "mercy", "blessing", "work"], "Psalm", 90, 1, 17),
    ("psalm-139-search-me", "psalms", "Search Me, O God", "King David",
     ["self-examination", "purity", "guidance", "holiness"], "Psalm", 139, 23, 24),
    ("psalm-143-morning", "psalms", "Morning Prayer for Guidance", "King David",
     ["morning", "guidance", "deliverance", "god's will"], "Psalm", 143, 8, 10),

    # ---- 5. Patriarchs, Leaders & Kings (19) ----
    ("ot-abraham-sodom", "ot-leaders", "Abraham Interceding for the Righteous", "Abraham",
     ["intercession", "mercy", "justice", "humility"], "Genesis", 18, 23, 32),
    ("ot-abraham-servant", "ot-leaders", "Abraham's Servant Asking Guidance", "Eliezer (Abraham's Servant)",
     ["guidance", "kindness", "faithfulness", "family"], "Genesis", 24, 12, 14),
    ("ot-jacob-deliverance", "ot-leaders", "Jacob's Prayer for Deliverance", "Jacob",
     ["deliverance", "humility", "promises", "family"], "Genesis", 32, 9, 12),
    ("ot-moses-intercession", "ot-leaders", "Moses Interceding for Israel", "Moses",
     ["intercession", "mercy", "covenant", "forgiveness"], "Exodus", 32, 11, 13),
    ("ot-moses-glory", "ot-leaders", "Moses: Shew Me Thy Glory", "Moses",
     ["presence", "guidance", "glory", "grace"], "Exodus", 33, 12, 18),
    ("ot-aaronic-blessing", "ot-leaders", "The Aaronic Blessing", "Aaron & the Priests",
     ["blessing", "protection", "grace", "peace"], "Numbers", 6, 24, 26),
    ("ot-samson-strength", "ot-leaders", "Samson's Final Prayer for Strength", "Samson",
     ["strength", "repentance", "deliverance"], "Judges", 16, 28, 28),
    ("ot-david-gratitude", "ot-leaders", "David's Prayer of Humble Gratitude", "King David",
     ["humility", "thanksgiving", "covenant", "praise"], "2 Samuel", 7, 18, 29),
    ("ot-jabez-prayer", "ot-leaders", "Jabez's Prayer", "Jabez",
     ["blessing", "protection", "guidance", "keep from evil"], "1 Chronicles", 4, 10, 10),
    ("ot-david-dedication", "ot-leaders", "David's Prayer of Dedication & Praise", "King David",
     ["praise", "stewardship", "sovereignty", "dedication"], "1 Chronicles", 29, 10, 19),
    ("ot-solomon-wisdom", "ot-leaders", "Solomon's Prayer for Wisdom", "King Solomon",
     ["wisdom", "discernment", "humility", "leadership"], "1 Kings", 3, 6, 9),
    ("ot-solomon-temple", "ot-leaders", "Solomon's Temple Dedication", "King Solomon",
     ["worship", "forgiveness", "covenant", "faithfulness"], "1 Kings", 8, 23, 30),
    ("ot-asa-help-us", "ot-leaders", "Asa's Prayer: LORD, Help Us", "King Asa",
     ["reliance", "strength", "battle", "trust"], "2 Chronicles", 14, 11, 11),
    ("ot-jehoshaphat-eyes", "ot-leaders", "Jehoshaphat: Our Eyes Are Upon Thee", "King Jehoshaphat",
     ["trust", "deliverance", "fear", "sovereignty"], "2 Chronicles", 20, 6, 12),
    ("ot-hezekiah-deliverance", "ot-leaders", "Hezekiah's Prayer for Deliverance", "King Hezekiah",
     ["deliverance", "crisis", "glory", "faith"], "2 Kings", 19, 15, 19),
    ("ot-hezekiah-sickness", "ot-leaders", "Hezekiah's Prayer in Sickness", "King Hezekiah",
     ["healing", "sickness", "faithfulness", "mercy"], "2 Kings", 20, 2, 3),
    ("ot-ezra-confession", "ot-leaders", "Ezra's Prayer of Confession", "Ezra",
     ["confession", "repentance", "grace", "humility"], "Ezra", 9, 6, 15),
    ("ot-nehemiah-jerusalem", "ot-leaders", "Nehemiah's Prayer for Jerusalem", "Nehemiah",
     ["confession", "restoration", "mercy", "favor"], "Nehemiah", 1, 5, 11),
    ("ot-agur-contentment", "ot-leaders", "Agur's Prayer for Contentment", "Agur",
     ["contentment", "truth", "provision", "humility"], "Proverbs", 30, 7, 9),

    # ---- 6. Prayers of the Prophets (9) ----
    ("prophet-elijah-carmel", "prophets", "Elijah on Mount Carmel", "Elijah",
     ["revival", "truth", "glory", "turning hearts"], "1 Kings", 18, 36, 37),
    ("prophet-elisha-eyes", "prophets", "Elisha: Open His Eyes", "Elisha",
     ["protection", "faith", "spiritual sight", "peace"], "2 Kings", 6, 17, 17),
    ("prophet-isaiah-look-down", "prophets", "Isaiah: Look Down from Heaven", "Isaiah",
     ["mercy", "redemption", "fatherhood", "revival"], "Isaiah", 63, 15, 16),
    ("prophet-isaiah-potter", "prophets", "Isaiah: Thou Art Our Father & Potter", "Isaiah",
     ["surrender", "humility", "mercy", "fatherhood"], "Isaiah", 64, 8, 9),
    ("prophet-jeremiah-heal-me", "prophets", "Jeremiah: Heal Me, O LORD", "Jeremiah",
     ["healing", "salvation", "praise"], "Jeremiah", 17, 14, 14),
    ("prophet-jeremiah-nothing-hard", "prophets", "Jeremiah: Nothing Too Hard for Thee", "Jeremiah",
     ["faith", "sovereignty", "mercy", "trust"], "Jeremiah", 32, 17, 25),
    ("prophet-daniel-confession", "prophets", "Daniel's Prayer of Confession", "Daniel",
     ["confession", "intercession", "mercy", "restoration"], "Daniel", 9, 4, 19),
    ("prophet-jonah-deep", "prophets", "Jonah's Prayer from the Deep", "Jonah",
     ["distress", "repentance", "salvation", "thanksgiving"], "Jonah", 2, 2, 9),
    ("prophet-habakkuk-trust", "prophets", "Habakkuk's Prayer of Unshakable Trust", "Habakkuk",
     ["trust", "joy", "strength", "hardship"], "Habakkuk", 3, 17, 19),

    # ---- 7. Humble Cries & Songs of Faith (Gospels) (8) ----
    ("seeker-zacharias", "seekers", "Zacharias's Song of Praise (Benedictus)", "Zacharias",
     ["praise", "redemption", "mercy", "peace"], "Luke", 1, 68, 79),
    ("seeker-simeon", "seekers", "Simeon's Prayer of Peace (Nunc Dimittis)", "Simeon",
     ["peace", "salvation", "light", "fulfillment"], "Luke", 2, 29, 32),
    ("seeker-leper", "seekers", "The Leper: If Thou Wilt", "A Leper",
     ["healing", "humility", "faith", "cleansing"], "Matthew", 8, 2, 2),
    ("seeker-peter-water", "seekers", "Peter on the Water: Lord, Save Me", "Simon Peter",
     ["rescue", "fear", "urgent help", "salvation"], "Matthew", 14, 30, 30),
    ("seeker-father-unbelief", "seekers", "Help Thou Mine Unbelief", "A Father",
     ["faith", "doubt", "healing", "honesty", "family"], "Mark", 9, 24, 24),
    ("seeker-bartimaeus", "seekers", "Blind Bartimaeus: Have Mercy on Me", "Bartimaeus",
     ["mercy", "healing", "persistent faith", "sight"], "Mark", 10, 47, 51),
    ("seeker-publican", "seekers", "The Publican: Be Merciful to Me", "The Publican",
     ["humility", "repentance", "mercy", "justification"], "Luke", 18, 13, 13),
    ("seeker-thief-cross", "seekers", "The Penitent Thief: Remember Me", "Penitent Thief",
     ["salvation", "mercy", "grace", "kingdom"], "Luke", 23, 42, 42),
]


def main():
    with open(KJV_PATH, "rb") as f:
        raw_bytes = f.read()
    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    if sha256 != EXPECTED_KJV_SHA256:
        print(f"ERROR: KJV.txt SHA-256 mismatch: {sha256}", file=sys.stderr)
        sys.exit(1)

    verses = {}
    idx = 0
    for line in raw_bytes.decode("utf-8-sig").splitlines():
        line = line.strip()
        if not line:
            continue
        m = re.match(r"^(.+?)\s+(\d+):(\d+)\s+(.*)$", line)
        if not m:
            continue
        bk, ch, v, txt = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
        verses[(bk, ch, v)] = (idx, txt)
        idx += 1

    assert idx == 31102, f"Expected 31,102 verses, got {idx}"

    cat_counts = {c["id"]: 0 for c in CATEGORIES}
    prayers_out = []
    total_verses = 0
    seen_ids = set()

    for pid, cat, title, speaker, themes, bk, ch, v1, v2 in PRAYERS_SPEC:
        assert pid not in seen_ids, f"Duplicate prayer id: {pid}"
        seen_ids.add(pid)
        assert cat in cat_counts, f"Unknown category: {cat}"

        p_verses = []
        first_idx = None
        for v in range(v1, v2 + 1):
            key = (bk, ch, v)
            if key not in verses:
                raise RuntimeError(f"Missing KJV verse {key} for prayer {pid}")
            v_idx, v_txt = verses[key]
            if first_idx is None:
                first_idx = v_idx
            p_verses.append({"v": v, "text": v_txt})
            total_verses += 1

        disp_book = "Psalms" if bk == "Psalm" else bk
        ref = f"{bk} {ch}:{v1}" if v1 == v2 else f"{bk} {ch}:{v1}\u2013{v2}"

        prayers_out.append({
            "id": pid,
            "category": cat,
            "title": title,
            "speaker": speaker,
            "themes": themes,
            "book": bk,
            "displayBook": disp_book,
            "chapter": ch,
            "startVerse": v1,
            "endVerse": v2,
            "ref": ref,
            "firstVerseIndex": first_idx,
            "verses": p_verses,
        })
        cat_counts[cat] += 1

    categories_out = [
        {"id": c["id"], "label": c["label"], "count": cat_counts[c["id"]]}
        for c in CATEGORIES
    ]

    payload = {
        "source": {
            "title": "King James Bible (Pure Cambridge Edition)",
            "file": "data/KJV.txt",
            "sha256": sha256,
            "license": "Public Domain (Unaltered Pure Cambridge Edition verbatim extraction)",
        },
        "stats": {
            "total": len(prayers_out),
            "verses": total_verses,
            "categories": len(categories_out),
        },
        "categories": categories_out,
        "prayers": prayers_out,
    }

    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")

    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"BUILT {OUT_PATH}: {len(prayers_out)} prayers, {total_verses} verses across {len(categories_out)} categories ({size_kb:.1f} KB)")
    for c in categories_out:
        print(f"  - {c['label']} ({c['id']}): {c['count']}")


if __name__ == "__main__":
    main()
