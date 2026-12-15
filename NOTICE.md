# Notices, sources and licenses

This repository builds **梵高地图 / Van Gogh Atlas**, an independent,
non-commercial digital humanities project. It is not affiliated with the
Van Gogh Museum, Huygens ING, Wikimedia or any other institution named here.

## Code

The source code, scripts, HTML, CSS and JavaScript in this repository are
released under the MIT License. See [LICENSE](LICENSE).

## The letters

The letter texts, translations, notes and related manuscripts come from:

> Leo Jansen, Hans Luijten and Nienke Bakker (eds.), *Vincent van Gogh – The
> Letters* (2009), Amsterdam & The Hague: Van Gogh Museum & Huygens ING,
> <https://vangoghletters.org>.

The TEI XML source files are published under the
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International
License (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The build script in this repository downloads the 2018 Internet Archive
snapshot of `vangoghxml.zip` and converts it to JSON and HTML.

The derived letter data in this repository —
`data/letters/`, `data/letters-index.json`,
`data/letters-search.json` and `data/letters-meta.json` — and the letter
content displayed by the website remain under **CC BY-NC-SA 4.0**. They may
not be used commercially, and any adaptation must carry the same license and
attribution.

## Painting metadata

Painting metadata comes from
[Wikidata](https://www.wikidata.org/) via its public SPARQL endpoint and is
available under CC0. The build script also queries Wikimedia Commons for
thumbnail URLs, dimensions and image license metadata.

## Images

All painting images are loaded from
[Wikimedia Commons](https://commons.wikimedia.org/); each image carries the
license stated on its Commons file page. The website links to that page from
each painting detail view and displays the short license name returned by the
Commons API.

The local hero image `assets/img/hero-starry-night.jpg` is a thumbnail of
[File:Van Gogh - Starry Night 2.jpg](https://commons.wikimedia.org/wiki/File:Van_Gogh_-_Starry_Night_2.jpg),
released under CC BY-SA 4.0. The painting itself is in the public domain.

## Maps

Basemap tiles are provided by
[OpenStreetMap](https://www.openstreetmap.org/) contributors under the Open
Database License (ODbL). The OpenStreetMap tile usage policy applies.

## Libraries

- [Leaflet](https://leafletjs.com/) 1.9.4 — BSD 2-Clause License.
- [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster)
  1.5.3 — MIT License.

The library licenses are included alongside the vendored files under
`assets/vendor/`.
