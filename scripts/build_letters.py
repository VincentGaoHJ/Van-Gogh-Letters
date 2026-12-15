#!/usr/bin/env python3
"""Parse the Van Gogh Letters TEI XML into JSON for the website.

The source edition is:
  Leo Jansen, Hans Luijten, Nienke Bakker (eds.) (2009),
  'Vincent van Gogh - The Letters'. Amsterdam & The Hague:
  Van Gogh Museum & Huygens ING. http://vangoghletters.org

The XML documents are licensed CC BY-NC-SA 4.0. The derived JSON in this
repository is shared under the same licence.

Outputs:
  data/letters-index.json      metadata for all letters and related manuscripts
  data/letters/<id>.json       one file per letter with original + translation
  data/letters-search.json     plain-text index used for full-text search
  data/letters-meta.json       aggregate statistics
"""
from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sys
import time
import urllib.error
import urllib.request
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
DATA = ROOT / "data"
LETTERS_OUT = DATA / "letters"
CACHE.mkdir(exist_ok=True)
DATA.mkdir(exist_ok=True)
LETTERS_OUT.mkdir(exist_ok=True)

TEI = "{http://www.tei-c.org/ns/1.0}"
VG = "{http://www.vangoghletters.org/ns/}"

USER_AGENT = (
    "VanGoghLetters/0.1 (personal art history project; "
    "https://github.com/VincentGaoHJ/Van-Gogh-Letters)"
)
ZIP_URLS = [
    "https://web.archive.org/web/20181206020636id_/http://vangoghletters.org/vg/vangoghxml.zip",
    "https://web.archive.org/web/2020id_/http://vangoghletters.org/vg/vangoghxml.zip",
]
SOURCE = {
    "title": "Vincent van Gogh – The Letters",
    "editors": ["Leo Jansen", "Hans Luijten", "Nienke Bakker"],
    "year": 2009,
    "publisher": "Van Gogh Museum & Huygens ING",
    "url": "https://vangoghletters.org",
    "license": "CC BY-NC-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
}

MONTHS = {
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6,
    "july": 7, "august": 8, "september": 9, "october": 10, "november": 11,
    "december": 12,
}
MONTH_RE = r"(?:January|February|March|April|May|June|July|August|September|October|November|December)"

DUTCH_WORDS = set("""
de het een ik je jij u hij zij wij jullie ze dat die zijn niet van voor maar ook
mij mijn heb heeft hebben had hadden ben bent is was waren met op te in en of als
dan nog al wel geen naar om door aan bij uit over tussen onder tot deze dit wat
wie waar hoe waarom omdat want dus toch even weer graag heel veel weinig moet
moeten kan kunnen kon zou zouden zal zullen wil willen weet weten zie zien
""".split())
FRENCH_WORDS = set("""
le la les un une des et est je tu il elle nous vous ils elles de du que qui dans
pour pas ne se ce cette ces mon ma mes ton ta tes son sa ses mais ou avec sans
sur sous entre comme tres bien plus moins tout tous toute encore deja aussi moi
toi lui leur leurs notre votre j ai as avons avez ont suis es sommes etes sont
""".split())
ENGLISH_WORDS = set("""
the and to of in is was it that i you he she we they my your his her our their
for with not but on at as be have has had do does did this these those from by
or if when which who what how why there here so very much more less still
already again will would can could should may might must about after before
between into over under letter dear thanks thank
""".split())


def log(message: str) -> None:
    print(f"[letters] {message}", file=sys.stderr, flush=True)


def local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def escape_text(text: str | None) -> str:
    return html.escape(text or "", quote=False)


def escape_attr(text: str) -> str:
    return html.escape(text or "", quote=True)


def ensure_source(refresh: bool) -> Path:
    """Download and extract the XML archive into .cache/."""
    zip_path = CACHE / "vangoghxml.zip"
    source_dir = CACHE / "vangoghxml"
    if refresh or not zip_path.exists():
        log("downloading vangoghxml.zip ...")
        last_error = None
        for url in ZIP_URLS:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=600) as resp, open(
                    zip_path.with_suffix(".part"), "wb"
                ) as out:
                    shutil.copyfileobj(resp, out)
                zip_path.with_suffix(".part").replace(zip_path)
                last_error = None
                break
            except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as exc:
                last_error = exc
                log(f"download failed from {url}: {exc}")
                time.sleep(3)
        if last_error is not None:
            raise RuntimeError(
                "could not download vangoghxml.zip; place it at .cache/vangoghxml.zip manually"
            ) from last_error

    marker = source_dir / "let001.xml"
    if refresh or not marker.exists():
        log("extracting vangoghxml.zip ...")
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(source_dir)
    return source_dir


def first_text(root: ET.Element, path: str) -> str | None:
    el = root.find(path)
    if el is None:
        return None
    text = "".join(el.itertext()).strip()
    return text or None


def parse_date(date_text: str | None, title: str | None) -> tuple[str | None, int | None, str | None]:
    text = date_text or ""
    year_match = re.search(r"\b(1[89]\d{2})\b", text)
    if not year_match and title:
        year_match = re.search(r"\b(1[89]\d{2})\b", title)
    year = int(year_match.group(1)) if year_match else None
    if not year:
        return None, None, None

    month_match = re.search(rf"\b({MONTH_RE})\b", text, re.I)
    if not month_match:
        return f"{year:04d}", year, "year"
    month = MONTHS[month_match.group(1).lower()]

    before = text[:month_match.start()]
    day_match = re.search(r"(\d{1,2})(?:\s*[-–—]\s*\d{1,2})?\s*$", before.rstrip(", "))
    day = int(day_match.group(1)) if day_match else 1
    if not 1 <= day <= 31:
        day = 1
        precision = "month"
    else:
        precision = "day" if day_match else "month"
    return f"{year:04d}-{month:02d}-{day:02d}", year, precision


def detect_language(text: str) -> str:
    words = re.findall(r"[A-Za-zÀ-ÿ']+", text.lower())
    counts = {
        "nl": sum(1 for w in words if w in DUTCH_WORDS),
        "fr": sum(1 for w in words if w in FRENCH_WORDS),
        "en": sum(1 for w in words if w in ENGLISH_WORDS),
    }
    return max(counts, key=counts.get) if any(counts.values()) else "nl"


def normalize_html(fragment: str) -> str:
    fragment = re.sub(r"\s+", " ", fragment)
    return fragment.strip()


def ref_href(target: str | None) -> str | None:
    if not target:
        return None
    target = target.strip()
    if target.startswith("http://") or target.startswith("https://"):
        return target
    match = re.match(r"(let\d+[a-z]?|RM\d+)\.xml(?:#(.*))?$", target)
    if match:
        name = match.group(1)
        letter_id = name[3:] if name.startswith("let") else name
        href = f"letter.html?id={letter_id}"
        fragment = match.group(2) or ""
        if fragment.startswith("n-"):
            fm = re.match(r"(n-[^\s;,#]+)", fragment)
            if fm:
                href += "#" + fm.group(1)
        return href
    if target.startswith("#n-"):
        return target
    # #l-... line anchors are not rendered, and documentation.xml is not part
    # of this edition's XML bundle.
    return None


def make_inline_renderer(note_numbers: set[str]):
    def render_inline(el: ET.Element) -> str:
        parts: list[str] = []
        if el.text:
            parts.append(escape_text(el.text))
        for child in el:
            tag = local(child.tag)
            if tag in ("lb", "whiteline", "suppliedMilestone"):
                parts.append(" ")
            elif tag in ("pb", "figure", "graphic", "zone", "surface", "note"):
                pass
            elif tag == "c":
                if child.get("type") != "shy":
                    parts.append(render_inline(child))
            elif tag == "hi":
                rend = (child.get("rend") or "").lower()
                inner = render_inline(child)
                if "ital" in rend:
                    parts.append(f"<em>{inner}</em>")
                elif "bold" in rend:
                    parts.append(f"<strong>{inner}</strong>")
                elif "sup" in rend:
                    parts.append(f"<sup>{inner}</sup>")
                elif "sub" in rend:
                    parts.append(f"<sub>{inner}</sub>")
                else:
                    parts.append(inner)
            elif tag == "ref":
                inner = render_inline(child)
                href = ref_href(child.get("target"))
                if href:
                    parts.append(
                        f'<a href="{escape_attr(href)}" rel="noopener">{inner}</a>'
                    )
                else:
                    parts.append(inner)
            elif tag == "anchor":
                n = child.get("n")
                if n and n in note_numbers:
                    parts.append(
                        f'<sup class="noteref"><a href="#n-{escape_attr(n)}">{escape_text(n)}</a></sup>'
                    )
            elif tag == "supplied":
                parts.append(f'<span class="supplied">{render_inline(child)}</span>')
            elif tag in ("rs", "bibleref"):
                parts.append(render_inline(child))
            else:
                parts.append(render_inline(child))
            if child.tail:
                parts.append(escape_text(child.tail))
        return "".join(parts)

    return render_inline


def render_div(div: ET.Element, render_inline) -> str:
    parts = []
    for child in div:
        tag = local(child.tag)
        if tag in ("ab", "p"):
            inner = normalize_html(render_inline(child))
            if inner:
                cls = ' class="indent"' if "indent" in (child.get("rend") or "") else ""
                parts.append(f"<p{cls}>{inner}</p>")
        elif tag == "div":
            if child.get("type") not in ("textualNotes", "notes"):
                parts.append(render_div(child, render_inline))
        elif tag in ("figure", "graphic", "pb", "lb", "whiteline", "note"):
            pass
        else:
            inner = normalize_html(render_inline(child) + escape_text(child.tail))
            if inner:
                parts.append(inner)
    return "".join(parts)


def render_note_content(note: ET.Element, render_inline) -> str:
    parts: list[str] = []
    buffer: list[str] = []

    def flush() -> None:
        if buffer:
            inner = normalize_html("".join(buffer))
            if inner:
                parts.append(f"<p>{inner}</p>")
            buffer.clear()

    if note.text:
        buffer.append(escape_text(note.text))
    for child in note:
        tag = local(child.tag)
        if tag in ("p", "ab"):
            flush()
            inner = normalize_html(render_inline(child))
            if inner:
                parts.append(f"<p>{inner}</p>")
        elif tag == "div":
            flush()
            parts.append(render_div(child, render_inline))
        elif tag in ("figure", "graphic", "pb", "lb", "whiteline"):
            pass
        else:
            buffer.append(render_inline(child))
            if child.tail:
                buffer.append(escape_text(child.tail))
    flush()
    return "".join(parts)


def render_notes(div: ET.Element, render_inline, prefix: str = "n-", show_n: bool = False) -> str:
    parts = []
    for i, note in enumerate(div.findall(TEI + "note"), start=1):
        n = note.get("n") or str(i)
        note_html = render_note_content(note, render_inline)
        if not note_html:
            continue
        label = (
            f'<span class="note-label">l. {escape_text(n)}</span> '
            if show_n else
            f'<span class="note-label">{escape_text(n)}</span> '
        )
        parts.append(
            f'<div class="note-entry" id="{prefix}{escape_attr(n)}">{label}{note_html}</div>'
        )
    if not parts:
        return ""
    return '<div class="notes-list">' + "".join(parts) + "</div>"


def plain_text(el: ET.Element) -> str:
    text = " ".join("".join(el.itertext()).split())
    return text


def block_text(div: ET.Element) -> str:
    """Plain text of the letter body, excluding nested editorial notes."""
    parts: list[str] = []

    def walk(el: ET.Element) -> None:
        for child in el:
            tag = local(child.tag)
            if tag == "note":
                continue
            if tag == "div" and child.get("type") in ("textualNotes", "notes"):
                continue
            if tag in ("ab", "p"):
                parts.append(" ".join("".join(child.itertext()).split()))
                continue
            walk(child)

    walk(div)
    return " ".join(part for part in parts if part)


def parse_letter(path: Path) -> tuple[dict, dict, str]:
    root = ET.parse(path).getroot()
    stem = path.stem
    is_manuscript = stem.upper().startswith("RM")
    letter_id = stem[3:] if stem.startswith("let") else stem

    heading = root.find(".//" + VG + "letHeading")
    sender = recipient = place = date_text = None
    if heading is not None:
        for child in heading:
            tag = local(child.tag)
            value = "".join(child.itertext()).strip() or None
            if tag == "author":
                sender = value
            elif tag == "addressee":
                recipient = value
            elif tag == "placeLet":
                place = value
            elif tag == "dateLet":
                date_text = value

    title = first_text(root, ".//" + TEI + "title")
    ids = {}
    for idno in root.findall(".//" + VG + "letIdentifier/" + TEI + "idno"):
        ids[idno.get("type")] = (idno.text or "").strip()

    body = root.find(".//" + TEI + "body")
    divs = {}
    if body is not None:
        for div in body.iter(TEI + "div"):
            divs.setdefault(div.get("type"), div)

    notes_div = divs.get("notes")
    note_numbers = set()
    if notes_div is not None:
        note_numbers = {n.get("n") for n in notes_div.findall(TEI + "note") if n.get("n")}
    render_inline = make_inline_renderer(note_numbers)

    original_div = divs.get("original")
    translation_div = divs.get("translation")
    textual_div = divs.get("textualNotes")
    original_html = render_div(original_div, render_inline) if original_div is not None else ""
    translation_html = render_div(translation_div, render_inline) if translation_div is not None else ""
    notes_html = render_notes(notes_div, make_inline_renderer(note_numbers)) if notes_div is not None else ""
    textual_html = (
        render_notes(textual_div, make_inline_renderer(note_numbers), prefix="tn-", show_n=True)
        if textual_div is not None else ""
    )

    original_text = block_text(original_div) if original_div is not None else ""
    translation_text = block_text(translation_div) if translation_div is not None else ""
    iso, year, precision = parse_date(date_text, title)
    language = detect_language(original_text) if original_text else None

    if sender and "Vincent van Gogh" in sender:
        direction = "from"
    elif recipient and "Vincent van Gogh" in recipient:
        direction = "to"
    else:
        direction = "other"

    if is_manuscript:
        match = re.search(r"(\d+)", stem)
        order = (1, int(match.group(1)) if match else 0, 0, stem)
    else:
        match = re.match(r"(\d+)([a-z]*)$", letter_id)
        number = int(match.group(1)) if match else 0
        suffix = match.group(2) if match else ""
        order = (0, number, 0 if not suffix else ord(suffix[0]), stem)

    snippet = translation_text or original_text
    if len(snippet) > 190:
        snippet = snippet[:187].rstrip() + "…"

    index_item = {
        "id": letter_id,
        "type": "manuscript" if is_manuscript else "letter",
        "number": ids.get("jlb") or letter_id,
        "collected": ids.get("collectedletters"),
        "sender": sender,
        "recipient": recipient,
        "place": place,
        "date": date_text,
        "dateISO": iso,
        "datePrecision": precision,
        "year": year,
        "language": language,
        "direction": direction,
        "snippet": snippet,
        "hasNotes": bool(notes_html),
        "hasTextualNotes": bool(textual_html),
        "order": list(order),
    }

    source_url = None
    if not is_manuscript:
        source_url = (
            "https://web.archive.org/web/20181206020636/"
            f"http://vangoghletters.org/vg/letters/let{letter_id}/letter.html"
        )
    else:
        source_url = "https://web.archive.org/web/20181206020636/http://vangoghletters.org/vg/"

    detail = {
        "id": letter_id,
        "type": index_item["type"],
        "number": index_item["number"],
        "title": title,
        "sender": sender,
        "recipient": recipient,
        "place": place,
        "date": date_text,
        "dateISO": iso,
        "datePrecision": precision,
        "year": year,
        "language": language,
        "direction": direction,
        "originalHtml": original_html,
        "translationHtml": translation_html,
        "notesHtml": notes_html,
        "textualNotesHtml": textual_html,
        "sourceUrl": source_url,
        "license": SOURCE["license"],
        "licenseUrl": SOURCE["licenseUrl"],
    }
    return index_item, detail, translation_text


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="re-download and re-parse everything")
    args = parser.parse_args()

    source_dir = ensure_source(args.refresh)
    files = sorted(source_dir.glob("let*.xml")) + sorted(source_dir.glob("RM*.xml"))
    if not files:
        raise SystemExit("no XML files found in the source archive")

    items = []
    search = {}
    detail_dir = LETTERS_OUT
    for old in detail_dir.glob("*.json"):
        old.unlink()

    for path in files:
        index_item, detail, translation_text = parse_letter(path)
        items.append(index_item)
        detail_dir.joinpath(f"{index_item['id']}.json").write_text(
            json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        search[index_item["id"]] = translation_text

    items.sort(key=lambda item: item["order"])

    letters = [i for i in items if i["type"] == "letter"]
    manuscripts = [i for i in items if i["type"] == "manuscript"]

    by_year = Counter(str(i["year"]) for i in letters if i["year"])
    all_by_year = Counter(str(i["year"]) for i in items if i["year"])
    places = Counter(i["place"] for i in letters if i["place"])
    senders = Counter(i["sender"] for i in letters if i["sender"])
    recipients = Counter(i["recipient"] for i in letters if i["recipient"])
    languages = Counter(i["language"] for i in letters if i["language"])
    from_vincent = sum(1 for i in letters if i["direction"] == "from")
    to_vincent = sum(1 for i in letters if i["direction"] == "to")
    years = [i["year"] for i in items if i["year"]]

    meta = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "source": SOURCE,
        "letters": {
            "total": len(letters),
            "manuscripts": len(manuscripts),
            "fromVincent": from_vincent,
            "toVincent": to_vincent,
            "other": len(letters) - from_vincent - to_vincent,
            "byYear": dict(sorted(by_year.items())),
            "minYear": min(years) if years else None,
            "maxYear": max(years) if years else None,
            "places": len(places),
            "topPlaces": places.most_common(12),
            "senderCounts": senders.most_common(12),
            "recipientCounts": recipients.most_common(12),
            "languages": dict(languages),
        },
        "allByYear": dict(sorted(all_by_year.items())),
    }

    DATA.joinpath("letters-index.json").write_text(
        json.dumps(
            {
                "generatedAt": meta["generatedAt"],
                "source": SOURCE,
                "items": items,
            },
            ensure_ascii=False, separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    DATA.joinpath("letters-search.json").write_text(
        json.dumps({"texts": search}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    DATA.joinpath("letters-meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    log(
        f"parsed {len(letters)} letters and {len(manuscripts)} manuscripts; "
        f"search index {len(search)} entries"
    )


if __name__ == "__main__":
    main()
