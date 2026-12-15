#!/usr/bin/env node
/**
 * Deploy-time sanity check for the static site.
 *
 * Runs locally, in the GitHub Actions CI workflow, and in the Amplify preBuild
 * phase. It checks that the referenced local files exist, the JSON data parses
 * and the aggregate statistics agree with the records.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
let checks = 0;

function check(condition, message) {
  checks += 1;
  if (!condition) errors.push(message);
}

function requireFile(relativePath) {
  check(existsSync(join(root, relativePath)), `missing file: ${relativePath}`);
}

function readJson(relativePath) {
  const fullPath = join(root, relativePath);
  try {
    return JSON.parse(readFileSync(fullPath, "utf8"));
  } catch (error) {
    errors.push(`cannot parse ${relativePath}: ${error.message}`);
    return null;
  }
}

const pages = ["index.html", "paintings.html", "letters.html", "letter.html", "about.html"];
const staticFiles = [
  "assets/css/style.css",
  "assets/js/common.js",
  "assets/js/home.js",
  "assets/js/paintings.js",
  "assets/js/letters.js",
  "assets/js/letter.js",
  "assets/img/hero-starry-night.jpg",
  "assets/img/favicon.svg",
  "assets/vendor/leaflet/leaflet.js",
  "assets/vendor/leaflet/leaflet.css",
  "assets/vendor/leaflet-markercluster/leaflet.markercluster.js",
  "assets/vendor/leaflet-markercluster/MarkerCluster.css",
  "assets/vendor/leaflet-markercluster/MarkerCluster.Default.css",
  "data/paintings.json",
  "data/museums.json",
  "data/paintings-meta.json",
  "data/letters-index.json",
  "data/letters-meta.json",
  "data/letters-search.json"
];

pages.forEach(requireFile);
staticFiles.forEach(requireFile);

for (const page of pages) {
  const html = readFileSync(join(root, page), "utf8");
  const links = html.matchAll(/(?:href|src)="([^"]+)"/g);
  for (const match of links) {
    const raw = match[1].trim();
    if (!raw) continue;
    const local = raw.split("#")[0].split("?")[0];
    if (!local) continue;
    if (/^(?:https?:|mailto:|tel:|data:|\/\/)/i.test(local)) continue;
    requireFile(local);
  }
  check(/<title>[^<]+<\/title>/.test(html), `missing <title> in ${page}`);
}

const paintings = readJson("data/paintings.json");
const museums = readJson("data/museums.json");
const paintingsMeta = readJson("data/paintings-meta.json");
const lettersIndex = readJson("data/letters-index.json");
const lettersMeta = readJson("data/letters-meta.json");
const lettersSearch = readJson("data/letters-search.json");

if (paintings && museums && paintingsMeta) {
  const items = paintings.paintings || [];
  const museumItems = museums.museums || [];
  const meta = paintingsMeta.paintings || {};
  check(items.length === meta.total, `paintings count ${items.length} != meta ${meta.total}`);
  check(
    museumItems.reduce((sum, museum) => sum + (museum.count || 0), 0) === items.length,
    "museum counts do not add up to the painting count"
  );
  check(
    museumItems.filter((museum) => museum.mapped).length === meta.mappedMuseums,
    "mapped museum count does not match meta"
  );
  const countries = new Set(
    museumItems.filter((museum) => museum.mapped && museum.country).map((museum) => museum.country)
  );
  check(countries.size === meta.countries, `country count ${countries.size} != meta ${meta.countries}`);
  check(
    items.every((painting) => Boolean(painting.id && painting.title)),
    "a painting record is missing id or title"
  );
}

if (lettersIndex && lettersMeta && lettersSearch) {
  const items = lettersIndex.items || [];
  const letters = items.filter((item) => item.type === "letter").length;
  const manuscripts = items.filter((item) => item.type === "manuscript").length;
  const meta = lettersMeta.letters || {};
  check(letters === meta.total, `letter count ${letters} != meta ${meta.total}`);
  check(manuscripts === meta.manuscripts, `manuscript count ${manuscripts} != meta ${meta.manuscripts}`);
  check(
    Object.keys(lettersSearch.texts || {}).length === items.length,
    "search index does not cover every letter/manuscript"
  );
  const ids = new Set();
  for (const item of items) {
    check(!ids.has(item.id), `duplicate letter id: ${item.id}`);
    ids.add(item.id);
    const detailPath = `data/letters/${item.id}.json`;
    requireFile(detailPath);
    const detail = readJson(detailPath);
    if (detail) {
      check(detail.id === item.id, `letter detail id mismatch: ${item.id}`);
      check(Boolean(detail.translationHtml || detail.originalHtml), `letter ${item.id} has no body`);
    }
  }
  check(
    Object.keys(lettersSearch.texts || {}).every((id) => ids.has(id)),
    "search index contains an unknown letter id"
  );
}

if (errors.length) {
  console.error(`Site validation failed (${errors.length}):`);
  for (const error of errors.slice(0, 50)) console.error(` - ${error}`);
  process.exit(1);
}

console.log(`Site validation passed (${checks} checks; ${pages.length} pages).`);
