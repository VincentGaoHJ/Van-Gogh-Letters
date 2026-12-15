/* Home page: museum map + letter teaser. */
(function () {
  "use strict";

  const VGA = window.VGA;
  const mapEl = document.getElementById("museum-map");
  const listEl = document.getElementById("museum-list");
  const panelEl = document.getElementById("map-panel");
  const searchEl = document.getElementById("museum-search");
  const countEl = document.getElementById("museum-count");
  const resetEl = document.getElementById("map-reset");
  const yearBarsEl = document.getElementById("year-bars");

  let map = null;
  let clusterGroup = null;
  let mappedMuseums = [];
  let markersById = new Map();
  let allMuseums = [];
  let selectedMuseumId = null;
  let paintingsPromise = null;
  let allBounds = null;
  let mapResizeObserver = null;

  const TILE_SIZE = 256;
  const MAP_LABEL_MAX_ZOOM = 2;

  // Never let the world shrink to an isolated square inside the map card.
  // The minimum zoom is the lowest zoom at which the tile layer still covers
  // the whole viewport (the "cover" fit, as opposed to the old "contain"
  // fit that left wide empty margins on narrow or very wide cards).
  function coverZoomForSize(size) {
    return Math.max(1, Math.ceil(Math.log2(Math.max(size.x, size.y) / TILE_SIZE)));
  }

  function updateMinZoom() {
    if (!map) return;
    const coverZoom = coverZoomForSize(map.getSize());
    map.setMinZoom(coverZoom);
    if (map.getZoom() < coverZoom) {
      map.setZoom(coverZoom, { animate: false });
    }
  }

  function updateMapLabels() {
    if (!map || !mapEl) return;
    const show = map.getZoom() <= MAP_LABEL_MAX_ZOOM;
    mapEl.classList.toggle("show-marker-labels", show);
    if (!show) return;

    const size = map.getSize();
    markersById.forEach(function (marker) {
      const icon = marker.getElement();
      if (!icon) return;
      const label = icon.querySelector(".museum-marker-label");
      if (!label) return;
      const point = map.latLngToContainerPoint(marker.getLatLng());
      const labelWidth = label.offsetWidth || 110;
      const fits =
        point.x >= 8 &&
        point.y >= 8 &&
        point.y <= size.y - 8 &&
        point.x + 14 + labelWidth <= size.x;
      icon.classList.toggle("label-outside", !fits);
    });
  }

  function loadPaintings() {
    if (!paintingsPromise) {
      paintingsPromise = VGA.fetchJSON("data/paintings.json").then(function (data) {
        return data.paintings || [];
      });
    }
    return paintingsPromise;
  }

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function fitAll() {
    if (map && allBounds && allBounds.isValid()) {
      updateMinZoom();
      map.fitBounds(allBounds, { padding: [20, 20], maxZoom: 4, animate: false });
    }
  }

  function markerLabel(museum) {
    return museum.mapLabel || museum.city || "";
  }

  function markerIcon(museum, selected) {
    const count = museum.count || 1;
    const size = Math.max(14, Math.min(34, Math.round(8 + Math.sqrt(count) * 1.8)));
    const label = markerLabel(museum);
    const labelHtml = label ? `<span class="museum-marker-label">${VGA.esc(label)}</span>` : "";
    return L.divIcon({
      className: selected ? "museum-marker is-selected" : "museum-marker",
      html: `<div class="museum-dot" style="width:${size}px;height:${size}px"></div>${labelHtml}`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2]
    });
  }

  function clusterIcon(cluster) {
    const count = cluster.getChildCount();
    let size = 38;
    if (count >= 100) size = 58;
    else if (count >= 30) size = 52;
    else if (count >= 8) size = 45;
    else if (count >= 3) size = 40;
    return L.divIcon({
      className: "cluster-marker",
      html: `<div class="cluster-inner">${count}</div>`,
      iconSize: L.point(size, size)
    });
  }

  function initMap() {
    if (!mapEl) return;
    if (typeof L === "undefined") {
      mapEl.innerHTML =
        '<div class="map-error"><p>地图组件加载失败。</p><p>请刷新页面，或直接前往 <a href="paintings.html">画作页</a> 浏览全部藏品。</p></div>';
      return;
    }

    map = L.map(mapEl, {
      zoomControl: true,
      scrollWheelZoom: false,
      minZoom: 1,
      attributionControl: true
    }).setView([30, 5], 2);
    updateMinZoom();

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      noWrap: true,
      bounds: [[-85.05112878, -180], [85.05112878, 180]],
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    }).addTo(map);

    clusterGroup = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: false,
      removeOutsideVisibleBounds: true,
      maxClusterRadius: 46,
      disableClusteringAtZoom: 13,
      iconCreateFunction: clusterIcon
    });
    map.addLayer(clusterGroup);
    map.on("zoomend", updateMapLabels);
    map.on("moveend", updateMapLabels);

    if (resetEl) {
      resetEl.addEventListener("click", function () {
        showMuseumList();
        fitAll();
        updateUrl(null);
      });
    }

    if (searchEl) {
      searchEl.addEventListener("input", function () {
        renderMuseumList(searchEl.value);
      });
    }

    if (listEl) {
      listEl.addEventListener("click", function (event) {
        const row = event.target.closest("[data-museum]");
        if (row) selectMuseum(row.getAttribute("data-museum"));
      });
    }

    if (panelEl) {
      panelEl.addEventListener("click", function (event) {
        const back = event.target.closest("[data-back]");
        if (back) {
          showMuseumList();
          fitAll();
          updateUrl(null);
          return;
        }
        const related = event.target.closest("[data-related]");
        if (related) {
          // The links are anchors; let the browser handle navigation.
          return;
        }
      });
    }

    let resizeFrame = 0;
    function handleMapResize() {
      if (resizeFrame) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(function () {
        resizeFrame = 0;
        if (!map) return;
        map.invalidateSize();
        updateMinZoom();
        updateMapLabels();
      });
    }

    window.addEventListener("resize", handleMapResize);
    if (typeof ResizeObserver !== "undefined") {
      mapResizeObserver = new ResizeObserver(handleMapResize);
      mapResizeObserver.observe(mapEl);
    }

    window.addEventListener("load", function () {
      if (!map) return;
      map.invalidateSize();
      updateMinZoom();
      if (!selectedMuseumId) fitAll();
      updateMapLabels();
    });

    // expose for tests / debugging
    VGA.homeMap = map;
  }

  function addMarkers() {
    if (!map || !clusterGroup) return;
    mappedMuseums = allMuseums
      .filter(function (m) {
        return m.mapped && Number.isFinite(Number(m.lat)) && Number.isFinite(Number(m.lon));
      })
      .sort(function (a, b) {
        return b.count - a.count || a.name.localeCompare(b.name);
      });

    mappedMuseums.forEach(function (museum) {
      const marker = L.marker([Number(museum.lat), Number(museum.lon)], {
        icon: markerIcon(museum),
        title: museum.name,
        keyboard: true,
        riseOnHover: true
      });
      marker.bindTooltip(
        `<strong>${VGA.esc(museum.name)}</strong><br><span>${VGA.esc(VGA.locationLine(museum))} · ${VGA.formatNumber(museum.count)} 件</span>`,
        {
          direction: "top",
          offset: [0, -6],
          className: "museum-tooltip",
          opacity: 1
        }
      );
      marker.on("click", function () {
        selectMuseum(museum.id);
      });
      markersById.set(museum.id, marker);
      clusterGroup.addLayer(marker);
    });

    allBounds = clusterGroup.getBounds();
    map.invalidateSize();
    updateMinZoom();
    fitAll();
    updateMapLabels();
    // The first layout can still be settling when the map is created (notably
    // on mobile emulation / before fonts and images finish loading). Fit once
    // more after the page has settled, unless the visitor already chose a
    // museum from the URL.
    window.setTimeout(function () {
      if (!map || selectedMuseumId) return;
      map.invalidateSize();
      updateMinZoom();
      fitAll();
      updateMapLabels();
    }, 250);
  }

  function updateUrl(museumId) {
    const url = new URL(window.location.href);
    if (museumId) url.searchParams.set("museum", museumId);
    else url.searchParams.delete("museum");
    window.history.replaceState({}, "", url.toString());
  }

  function renderMuseumList(query) {
    if (!listEl) return;
    const needle = normalize(query);
    const list = mappedMuseums.filter(function (museum) {
      if (!needle) return true;
      return normalize(
        [museum.name, museum.nameEn, museum.city, museum.cityEn, museum.country, museum.countryEn]
          .filter(Boolean)
          .join(" ")
      ).includes(needle);
    });
    if (countEl) countEl.textContent = VGA.formatNumber(list.length);

    if (!list.length) {
      listEl.innerHTML =
        '<div class="panel-empty"><p>没有找到匹配的地点。</p><p>试试城市名，例如 Amsterdam、Arles 或 Paris。</p></div>';
      return;
    }

    const max = list[0].count || 1;
    listEl.innerHTML = list
      .map(function (museum) {
        const width = Math.max(4, Math.round((museum.count / max) * 100));
        const active = museum.id === selectedMuseumId ? " is-active" : "";
        return `
          <button class="museum-row${active}" type="button" data-museum="${VGA.attr(museum.id)}">
            <span class="museum-name">${VGA.esc(museum.name)}</span>
            <span class="museum-count">${VGA.formatNumber(museum.count)}</span>
            <span class="museum-meta">${VGA.esc(VGA.locationLine(museum))}</span>
            <span class="museum-bar" aria-hidden="true"><i style="width:${width}%"></i></span>
          </button>`;
      })
      .join("");
  }

  function showMuseumList() {
    if (!panelEl) return;
    if (selectedMuseumId) {
      const previousMuseum = allMuseums.find(function (m) {
        return m.id === selectedMuseumId;
      });
      const previousMarker = markersById.get(selectedMuseumId);
      if (previousMuseum && previousMarker) {
        previousMarker.setIcon(markerIcon(previousMuseum, false));
      }
      selectedMuseumId = null;
    }
    panelEl.querySelectorAll(".panel-detail").forEach(function (node) {
      node.remove();
    });
    [".panel-head", ".panel-search", ".panel-list", ".panel-footnote"].forEach(function (selector) {
      const node = panelEl.querySelector(selector);
      if (node) node.hidden = false;
    });
    renderMuseumList(searchEl ? searchEl.value : "");
  }

  async function selectMuseum(id, options) {
    const opts = options || {};
    const museum = allMuseums.find(function (m) {
      return m.id === id;
    });
    if (!museum) {
      renderMuseumList(searchEl ? searchEl.value : "");
      return;
    }
    if (selectedMuseumId && selectedMuseumId !== id) {
      const previousMuseum = allMuseums.find(function (m) {
        return m.id === selectedMuseumId;
      });
      const previousMarker = markersById.get(selectedMuseumId);
      if (previousMuseum && previousMarker) {
        previousMarker.setIcon(markerIcon(previousMuseum, false));
      }
    }
    selectedMuseumId = id;
    const marker = markersById.get(id);
    if (marker) marker.setIcon(markerIcon(museum, true));

    if (map && museum.mapped) {
      const target = [Number(museum.lat), Number(museum.lon)];
      if (opts.skipAnimation) {
        map.setView(target, 13, { animate: false });
      } else {
        map.flyTo(target, Math.max(map.getZoom(), 13), { duration: 0.95 });
      }
    }

    updateUrl(id);
    renderMuseumDetail(museum);
  }

  function renderMuseumDetail(museum) {
    if (!panelEl) return;
    const detail = document.createElement("div");
    detail.className = "panel-detail";
    detail.setAttribute("aria-live", "polite");
    detail.innerHTML = `
      <div class="detail-top">
        <button class="panel-back" type="button" data-back>← 全部地点</button>
        <span class="detail-count">${VGA.formatNumber(museum.count)} 件</span>
      </div>
      <h3 class="detail-name">${VGA.esc(museum.name)}</h3>
      <p class="detail-meta">${VGA.esc(VGA.locationLine(museum))}${museum.nameEn ? ` · ${VGA.esc(museum.nameEn)}` : ""}</p>
      ${museum.mapped ? "" : '<p class="detail-warning">该收藏地点没有可用的地图坐标，可能是历史收藏来源或私人收藏。</p>'}
      <div class="detail-art-grid" id="detail-art-grid"><p class="detail-loading">正在加载画作…</p></div>
      <a class="detail-all" href="paintings.html?museum=${encodeURIComponent(museum.id)}">查看全部 ${VGA.formatNumber(museum.count)} 件画作 <span aria-hidden="true">→</span></a>
    `;

    // A museum detail takes over the whole panel.
    [".panel-head", ".panel-search", ".panel-list", ".panel-footnote"].forEach(function (selector) {
      const node = panelEl.querySelector(selector);
      if (node) node.hidden = true;
    });
    panelEl.querySelectorAll(".panel-detail").forEach(function (node) {
      node.remove();
    });
    panelEl.insertBefore(detail, panelEl.querySelector(".panel-footnote"));

    loadPaintings()
      .then(function (paintings) {
        const grid = detail.querySelector("#detail-art-grid");
        if (!grid) return;
        const items = paintings
          .filter(function (p) {
            return p.collectionId === museum.id;
          })
          .sort(function (a, b) {
            return (a.year || 0) - (b.year || 0) || (a.title || "").localeCompare(b.title || "");
          })
          .slice(0, 9);
        if (!items.length) {
          grid.innerHTML = '<p class="detail-loading">暂无画作数据。</p>';
          return;
        }
        grid.innerHTML = items
          .map(function (painting) {
            return `
              <a class="detail-thumb" href="paintings.html?painting=${encodeURIComponent(painting.id)}" title="${VGA.attr(painting.title)}">
                ${VGA.artImage(painting)}
              </a>`;
          })
          .join("");
      })
      .catch(function (error) {
        console.warn("[VGA] Could not load painting detail:", error);
        const grid = detail.querySelector("#detail-art-grid");
        if (grid) grid.innerHTML = '<p class="detail-loading">画作数据加载失败。</p>';
      });

  }

  function initYearBars(lettersMeta) {
    if (!yearBarsEl || !lettersMeta) return;
    const byYear = lettersMeta.letters.byYear || {};
    const years = Object.keys(byYear).map(Number).sort(function (a, b) { return a - b; });
    const max = Math.max.apply(null, years.map(function (year) { return byYear[String(year)]; }));
    yearBarsEl.innerHTML = years
      .map(function (year) {
        const count = byYear[String(year)];
        const height = Math.max(3, Math.round((count / max) * 100));
        return `
          <a class="year-bar" href="letters.html?year=${year}" style="--h:${height}%" aria-label="${year} 年，${count} 封信">
            <span class="year-bar-track"><span class="year-bar-fill"></span></span>
            <span class="year-bar-year">${year}</span>
          </a>`;
      })
      .join("");
  }

  async function boot() {
    initMap();
    const meta = await VGA.metaPromise;
    if (meta) initYearBars(meta.letters);

    try {
      const museumData = await VGA.fetchJSON("data/museums.json");
      allMuseums = museumData.museums || [];
      addMarkers();
      renderMuseumList();
    } catch (error) {
      console.error("[VGA] Could not load museums:", error);
      if (listEl) {
        listEl.innerHTML =
          '<div class="panel-empty"><p>馆藏数据加载失败。</p><p>请确认是通过本地 HTTP 服务器打开本站。</p></div>';
      }
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const initialMuseum = params.get("museum");
    if (initialMuseum) {
      await selectMuseum(initialMuseum, { initial: true, skipAnimation: true });
    }

    if (window.location.hash === "#map") {
      const mapSection = document.getElementById("map");
      if (mapSection) setTimeout(function () { mapSection.scrollIntoView({ behavior: "smooth" }); }, 150);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
