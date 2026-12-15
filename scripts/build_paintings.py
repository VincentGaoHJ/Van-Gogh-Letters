#!/usr/bin/env python3
"""Fetch and normalize Van Gogh's paintings from Wikidata.

Outputs:
  data/paintings.json
  data/museums.json
  data/paintings-meta.json

The script caches raw SPARQL responses and Wikimedia Commons image metadata in
.cache/ so that it can be re-run without hammering the public services.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

try:  # Optional: normalise traditional Chinese labels to simplified Chinese.
    from zhconv import convert as _zh_convert
except ImportError:  # pragma: no cover - the build still works without it
    _zh_convert = None

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
DATA = ROOT / "data"
CACHE.mkdir(exist_ok=True)
DATA.mkdir(exist_ok=True)

USER_AGENT = (
    "VanGoghLetters/0.1 (personal art history project; "
    "https://github.com/VincentGaoHJ/Van-Gogh-Letters)"
)
SPARQL_ENDPOINT = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"

# A few master scans are so large that Wikimedia's thumbnail service refuses
# to resize them. Replace those with an equivalent, normal-sized scan.
IMAGE_ALTERNATIVES = {
    "Van Gogh - Starry Night - Google Art Project.jpg":
        "Van Gogh - Starry Night 2.jpg",
}

# Wikidata's Chinese label for the Honolulu Museum of Art still uses its old
# name, and its "city" value does not mention Hawaii. Apply those display
# corrections here so a rebuild keeps the clearer map entry.
MUSEUM_OVERRIDES = {
    "Q128316": {
        "name": "火奴鲁鲁艺术博物馆（原檀香山艺术学院）",
        "nameEn": "Honolulu Museum of Art",
        "city": "火奴鲁鲁（夏威夷）",
        "cityEn": "Honolulu, Hawaii",
        "mapLabel": "夏威夷 · 火奴鲁鲁",
    },
    "Q176251": {"mapLabel": "马德里"},
    "Q82941": {"mapLabel": "圣保罗"},
    "Q1848918": {"mapLabel": "布宜诺斯艾利斯"},
}

# Q5582 = Vincent van Gogh, Q3305213 = painting
PAINTINGS_QUERY = """
SELECT ?painting ?paintingLabel ?collection ?collectionLabel ?coords
       ?image ?inception ?inventory ?country ?countryLabel ?city ?cityLabel
WHERE {
  ?painting wdt:P170 wd:Q5582 .
  ?painting wdt:P31/wdt:P279* wd:Q3305213 .
  OPTIONAL {
    ?painting wdt:P195 ?collection .
    OPTIONAL { ?collection wdt:P625 ?coords . }
    OPTIONAL { ?collection wdt:P17 ?country . }
    OPTIONAL { ?collection wdt:P131 ?city . }
  }
  OPTIONAL { ?painting wdt:P18 ?image . }
  OPTIONAL { ?painting wdt:P571 ?inception . }
  OPTIONAL { ?painting wdt:P217 ?inventory . }
  SERVICE wikibase:label {
    bd:serviceParam wikibase:language "__LANG__".
  }
}
"""


def log(message: str) -> None:
    print(f"[paintings] {message}", file=sys.stderr, flush=True)


def http_json(url: str, *, data: bytes | None = None, timeout: int = 180, attempts: int = 4):
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            req = urllib.request.Request(url, data=data, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.load(resp)
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as exc:
            last_error = exc
            wait = min(10 * attempt, 40)
            log(f"request failed ({exc}); retrying in {wait}s")
            time.sleep(wait)
    raise RuntimeError(f"request failed after {attempts} attempts: {last_error}")


def fetch_sparql(language: str, cache_name: str, refresh: bool) -> list[dict]:
    cache_file = CACHE / cache_name
    if cache_file.exists() and not refresh:
        log(f"using cached {cache_name}")
        return json.loads(cache_file.read_text(encoding="utf-8"))["results"]["bindings"]

    log(f"querying Wikidata ({language})...")
    query = PAINTINGS_QUERY.replace("__LANG__", language)
    body = urllib.parse.urlencode({"query": query, "format": "json"}).encode()
    payload = http_json(SPARQL_ENDPOINT, data=body)
    cache_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    rows = payload["results"]["bindings"]
    log(f"got {len(rows)} rows")
    return rows


def qid_from_uri(uri: str | None) -> str | None:
    if not uri:
        return None
    match = re.match(r"^https?://www\.wikidata\.org/entity/(Q\d+)$", uri)
    return match.group(1) if match else None


def parse_wkt_point(value: str | None) -> tuple[float, float] | None:
    """Parse 'Point(lon lat)' into (lat, lon)."""
    if not value:
        return None
    match = re.match(r"\s*Point\(\s*([-0-9.eE]+)\s+([-0-9.eE]+)\s*\)", value)
    if not match:
        return None
    lon = float(match.group(1))
    lat = float(match.group(2))
    return lat, lon


def image_filename(value: str | None) -> str | None:
    if not value:
        return None
    path = urllib.parse.urlparse(value).path
    name = urllib.parse.unquote(path.rstrip("/").rsplit("/", 1)[-1])
    return name or None


def label_of(row: dict, key: str) -> str | None:
    value = row.get(key, {}).get("value")
    return value or None


def clean_label(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    if _zh_convert:
        value = _zh_convert(value, "zh-hans")
    value = value.replace("凡高", "梵高").replace("梵谷", "梵高")
    return value.lstrip(":：").strip() or None


def merge_rows(en_rows: list[dict], zh_rows: list[dict]) -> tuple[list[dict], dict]:
    """Merge the English and Chinese SPARQL result sets into painting records."""
    paintings_by_id: dict[str, dict] = {}
    collections: dict[str, dict] = {}
    for rows, label_key in ((en_rows, "en"), (zh_rows, "zh")):
        for row in rows:
            pid = qid_from_uri(row.get("painting", {}).get("value"))
            if not pid:
                continue
            p = paintings_by_id.setdefault(pid, {
                "id": pid,
                "labels": {},
                "collection_ids": [],
                "images": [],
                "inceptions": [],
                "inventories": [],
            })
            painting_label = label_of(row, "paintingLabel")
            if painting_label:
                p["labels"][label_key] = painting_label

            cid = qid_from_uri(row.get("collection", {}).get("value"))
            if cid:
                if cid not in p["collection_ids"]:
                    p["collection_ids"].append(cid)
                c = collections.setdefault(cid, {
                    "id": cid, "labels": {}, "coords": None,
                    "country": None, "country_labels": {},
                    "city": None, "city_labels": {},
                })
                collection_label = label_of(row, "collectionLabel")
                if collection_label:
                    c["labels"][label_key] = collection_label
                if row.get("coords") and c["coords"] is None:
                    c["coords"] = parse_wkt_point(row["coords"]["value"])
                country = qid_from_uri(row.get("country", {}).get("value"))
                if country:
                    c["country"] = country
                    country_label = label_of(row, "countryLabel")
                    if country_label:
                        c["country_labels"][label_key] = country_label
                city = qid_from_uri(row.get("city", {}).get("value"))
                if city:
                    c["city"] = city
                    city_label = label_of(row, "cityLabel")
                    if city_label:
                        c["city_labels"][label_key] = city_label

            if row.get("image"):
                name = image_filename(row["image"]["value"])
                if name and name not in p["images"]:
                    p["images"].append(name)
            if row.get("inception") and row["inception"]["value"] not in p["inceptions"]:
                p["inceptions"].append(row["inception"]["value"])
            if row.get("inventory") and row["inventory"]["value"] not in p["inventories"]:
                p["inventories"].append(row["inventory"]["value"])

    def pref(labels: dict, fallback: str | None = None) -> str | None:
        return clean_label(labels.get("zh") or labels.get("en") or fallback)

    paintings = []
    for pid, p in sorted(paintings_by_id.items()):
        choose = next((cid for cid in p["collection_ids"] if collections[cid]["coords"]),
                      p["collection_ids"][0] if p["collection_ids"] else None)
        coll = collections.get(choose) if choose else None
        if coll:
            collection_id = coll["id"]
            collection_name = pref(coll["labels"])
            collection_name_en = coll["labels"].get("en")
            country_id = coll["country"]
            country_name = pref(coll["country_labels"])
            country_name_en = coll["country_labels"].get("en")
            city_id = coll["city"]
            city_name = pref(coll["city_labels"])
            city_name_en = coll["city_labels"].get("en")
            coords = coll["coords"]
            override = MUSEUM_OVERRIDES.get(collection_id, {})
            collection_name = override.get("name", collection_name)
            collection_name_en = override.get("nameEn", collection_name_en)
            city_name = override.get("city", city_name)
            city_name_en = override.get("cityEn", city_name_en)
        else:
            collection_id = "__unknown__"
            collection_name = "收藏地未定"
            collection_name_en = "Unknown location"
            country_id = country_name = country_name_en = city_id = city_name = city_name_en = None
            coords = None

        year = None
        for value in p["inceptions"]:
            m = re.match(r"(-?\d{3,4})", value)
            if m:
                year = int(m.group(1))
                break

        title_zh = clean_label(p["labels"].get("zh"))
        title_en = (p["labels"].get("en") or "").strip() or None
        if not title_zh and not title_en:
            log(f"painting {pid} has no label")
        if year is not None and year > 1890:
            # A handful of items in Wikidata are copies/afterworks or simply
            # misdated. Van Gogh died in 1890, so exclude those from the map.
            log(f"skipping {pid} ({title_en or title_zh}) with inception {year}")
            continue
        if title_zh and title_en and title_zh == title_en:
            title_zh = None
        title = title_zh or title_en or f"Works by Vincent van Gogh ({pid})"

        record = {
            "id": pid,
            "title": title,
            "titleZh": title_zh,
            "titleEn": title_en,
            "year": year,
            "collectionId": collection_id,
            "collection": collection_name,
            "collectionEn": collection_name_en,
            "countryId": country_id,
            "country": country_name,
            "countryEn": country_name_en,
            "city": city_name,
            "cityEn": city_name_en,
            "lat": coords[0] if coords else None,
            "lon": coords[1] if coords else None,
            "inventory": p["inventories"][0] if p["inventories"] else None,
            "imageFile": p["images"][0] if p["images"] else None,
            "wikidata": f"https://www.wikidata.org/wiki/{pid}",
        }
        paintings.append(record)

    collections_out = {}
    for cid, c in collections.items():
        coords = c["coords"]
        override = MUSEUM_OVERRIDES.get(cid, {})
        collections_out[cid] = {
            "id": cid,
            "name": override.get("name", pref(c["labels"])),
            "nameEn": override.get("nameEn", c["labels"].get("en")),
            "countryId": c["country"],
            "country": pref(c["country_labels"]),
            "countryEn": c["country_labels"].get("en"),
            "cityId": c["city"],
            "city": override.get("city", pref(c["city_labels"])),
            "cityEn": override.get("cityEn", c["city_labels"].get("en")),
            "mapLabel": override.get("mapLabel"),
            "lat": coords[0] if coords else None,
            "lon": coords[1] if coords else None,
            "mapped": bool(coords),
        }
    return paintings, collections_out


def strip_html(value: str | None) -> str | None:
    if not value:
        return None
    text = re.sub(r"<[^>]+>", " ", value)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text or None


def fetch_image_metadata(files: list[str], refresh: bool) -> dict[str, dict]:
    cache_file = CACHE / "imageinfo.json"
    cache = {}
    if cache_file.exists() and not refresh:
        cache = json.loads(cache_file.read_text(encoding="utf-8"))
    wanted = [f for f in files if f not in cache]
    if not wanted:
        log(f"using cached metadata for {len(files)} images")
        return cache

    batch_size = 40
    for start in range(0, len(wanted), batch_size):
        batch = wanted[start:start + batch_size]
        titles = "|".join("File:" + name for name in batch)
        params = {
            "action": "query",
            "format": "json",
            "formatversion": "2",
            "prop": "imageinfo",
            "iiprop": "url|size|extmetadata",
            "iiurlwidth": "640",
            "iiextmetadatafilter": "LicenseShortName|Artist|Credit",
            "titles": titles,
            "maxlag": "5",
        }
        url = COMMONS_API + "?" + urllib.parse.urlencode(params)
        payload = http_json(url, timeout=90)
        query = payload.get("query", {})
        if "error" in payload:
            log(f"Commons API error: {payload['error']}")
            time.sleep(3)
            continue

        link_map = {}
        for entry in query.get("normalized", []):
            link_map[entry["from"]] = entry["to"]
        for entry in query.get("redirects", []):
            link_map[entry["from"]] = entry["to"]

        def resolve(title: str) -> str:
            seen = set()
            while title in link_map and title not in seen:
                seen.add(title)
                title = link_map[title]
            return title

        pages = {}
        for page in query.get("pages", []):
            pages[page["title"]] = page

        for name in batch:
            page = pages.get(resolve("File:" + name))
            if not page or page.get("missing") or not page.get("imageinfo"):
                log(f"no Commons metadata for {name}")
                continue
            ii = page["imageinfo"][0]
            ext = ii.get("extmetadata", {})
            info = {
                "file": name,
                "thumb": (ii.get("thumburl") or "").split("?")[0] or None,
                "original": (ii.get("url") or "").split("?")[0] or None,
                "width": ii.get("width"),
                "height": ii.get("height"),
                "bytes": ii.get("size"),
                "license": strip_html(ext.get("LicenseShortName", {}).get("value")),
                "artist": strip_html(ext.get("Artist", {}).get("value")),
                "credit": strip_html(ext.get("Credit", {}).get("value")),
                "page": ii.get("descriptionurl"),
                # Files bigger than 512 MiB cannot be run through the
                # Wikimedia thumbnailer (the thumbnail URL returns HTTP 422).
                "thumbnailable": not ((ii.get("size") or 0) > 512 * 1024 * 1024),
            }
            cache[name] = info
        log(f"fetched image metadata {min(start + batch_size, len(wanted))}/{len(wanted)}")
        time.sleep(0.4)

    cache_file.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    return cache


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="ignore cached raw responses")
    args = parser.parse_args()

    en_rows = fetch_sparql("en", "paintings_en.json", args.refresh)
    zh_rows = fetch_sparql("zh-hans,zh-cn,zh,en", "paintings_zh.json", args.refresh)

    paintings, collections = merge_rows(en_rows, zh_rows)

    image_files = sorted({p["imageFile"] for p in paintings if p.get("imageFile")})
    image_files = sorted(
        set(image_files) | {
            IMAGE_ALTERNATIVES[name]
            for name in image_files if name in IMAGE_ALTERNATIVES
        }
    )
    image_info = fetch_image_metadata(image_files, args.refresh)

    for p in paintings:
        name = p.pop("imageFile", None)
        info = image_info.get(name) if name else None
        if info and not info.get("thumbnailable") and name in IMAGE_ALTERNATIVES:
            info = image_info.get(IMAGE_ALTERNATIVES[name]) or info
        if info:
            p["image"] = info["thumb"] if info["thumbnailable"] else None
            p["imageOriginal"] = info["original"]
            p["imageWidth"] = info["width"]
            p["imageHeight"] = info["height"]
            p["imageLicense"] = info["license"]
            p["imageAuthor"] = info["artist"]
            p["imageCredit"] = info["credit"]
            p["commons"] = info["page"]
        else:
            p["image"] = None
            p["imageOriginal"] = None
            p["imageWidth"] = None
            p["imageHeight"] = None
            p["imageLicense"] = None
            p["imageAuthor"] = None
            p["imageCredit"] = None
            p["commons"] = None

    # Build museum records and counts.
    museum_buckets: dict[str, list[dict]] = defaultdict(list)
    for p in paintings:
        museum_buckets[p["collectionId"]].append(p)

    museums = []
    for cid, items in museum_buckets.items():
        c = collections.get(cid)
        if c:
            museums.append({
                "id": cid,
                "name": c["name"] or cid,
                "nameEn": c["nameEn"],
                "count": len(items),
                "mapped": c["mapped"],
                "countryId": c["countryId"],
                "country": c["country"],
                "countryEn": c["countryEn"],
                "cityId": c["cityId"],
                "city": c["city"],
                "cityEn": c["cityEn"],
                "mapLabel": c.get("mapLabel"),
                "lat": c["lat"],
                "lon": c["lon"],
            })
        else:
            museums.append({
                "id": cid,
                "name": "收藏地未定",
                "nameEn": "Unknown location",
                "count": len(items),
                "mapped": False,
                "countryId": None,
                "country": None,
                "countryEn": None,
                "cityId": None,
                "city": None,
                "cityEn": None,
                "mapLabel": None,
                "lat": None,
                "lon": None,
            })

    museums.sort(key=lambda m: (m["id"] == "__unknown__", -m["count"], (m["name"] or "").casefold()))
    paintings.sort(key=lambda p: (p["year"] is None, p["year"] or 0, (p["title"] or "").casefold()))

    located = [p for p in paintings if p["collectionId"] != "__unknown__" and p["lat"] is not None]
    mapped_museums = [m for m in museums if m["mapped"]]
    countries = {m["country"] for m in mapped_museums if m.get("country")}

    meta = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "paintings": {
            "total": len(paintings),
            "withImage": sum(1 for p in paintings if p.get("image")),
            "withLocation": len(located),
            "collections": len([m for m in museums if m["id"] != "__unknown__"]),
            "mappedMuseums": len(mapped_museums),
            "countries": len(countries),
            "unknownLocation": sum(1 for p in paintings if p["collectionId"] == "__unknown__"),
            "withoutCoords": sum(1 for p in paintings if p["collectionId"] != "__unknown__" and p["lat"] is None),
            "minYear": min((p["year"] for p in paintings if p["year"]), default=None),
            "maxYear": max((p["year"] for p in paintings if p["year"]), default=None),
            "byYear": dict(sorted(Counter(str(p["year"]) for p in paintings if p["year"]).items())),
        },
        "museums": {
            "listed": len([m for m in museums if m["id"] != "__unknown__"]),
            "mapped": len(mapped_museums),
        },
    }

    DATA.joinpath("paintings.json").write_text(
        json.dumps({"generatedAt": meta["generatedAt"], "paintings": paintings},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    DATA.joinpath("museums.json").write_text(
        json.dumps({"generatedAt": meta["generatedAt"], "museums": museums},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    DATA.joinpath("paintings-meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    log(f"wrote {len(paintings)} paintings, {len(museums)} museums "
        f"({len(mapped_museums)} mapped, {len(countries)} countries)")
    huge = [name for name, info in image_info.items() if not info.get("thumbnailable")]
    if huge:
        log("images too large for Wikimedia thumbnails: " + ", ".join(huge))


if __name__ == "__main__":
    main()
