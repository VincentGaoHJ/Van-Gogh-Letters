/* Paintings gallery. */
(function () {
  "use strict";

  const VGA = window.VGA;
  const PAGE_SIZE = 24;

  const els = {
    search: document.getElementById("painting-search"),
    museum: document.getElementById("filter-museum"),
    country: document.getElementById("filter-country"),
    yearFrom: document.getElementById("filter-year-from"),
    yearTo: document.getElementById("filter-year-to"),
    sort: document.getElementById("filter-sort"),
    summary: document.getElementById("results-summary"),
    clear: document.getElementById("clear-filters"),
    grid: document.getElementById("paintings-grid"),
    empty: document.getElementById("empty-state"),
    loadWrap: document.getElementById("load-more-wrap"),
    loadMore: document.getElementById("load-more"),
    note: document.getElementById("results-note"),
    modal: document.getElementById("painting-modal"),
    modalArt: document.getElementById("modal-art"),
    modalBody: document.getElementById("modal-body")
  };

  const state = {
    query: "",
    museum: "",
    country: "",
    yearFrom: "",
    yearTo: "",
    sort: "year-asc"
  };

  let paintings = [];
  let paintingById = new Map();
  let visibleCount = PAGE_SIZE;
  let currentPaintingId = null;
  let lastFocused = null;
  let searchTimer = null;
  let baseTitle = document.title;

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function haystack(painting) {
    return normalize(
      [
        painting.title,
        painting.titleZh,
        painting.titleEn,
        painting.collection,
        painting.collectionEn,
        painting.country,
        painting.countryEn,
        painting.city,
        painting.cityEn,
        painting.inventory,
        painting.year
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function setSelectOptions(select, options, placeholder) {
    if (!select) return;
    const html = [`<option value="">${VGA.esc(placeholder)}</option>`]
      .concat(
        options.map(function (option) {
          return `<option value="${VGA.attr(option.value)}">${VGA.esc(option.label)}</option>`;
        })
      )
      .join("");
    select.innerHTML = html;
  }

  function buildOptions() {
    const museums = (window.__VGA_MUSEUMS__ || []).slice();
    museums.sort(function (a, b) {
      return (a.id === "__unknown__") - (b.id === "__unknown__") || b.count - a.count || (a.name || "").localeCompare(b.name || "");
    });
    setSelectOptions(
      els.museum,
      museums.map(function (m) {
        return { value: m.id, label: `${m.name}（${VGA.formatNumber(m.count)}）` };
      }),
      "全部收藏机构"
    );

    const countryMap = new Map();
    paintings.forEach(function (p) {
      if (!p.countryId) return;
      const key = p.countryId;
      if (!countryMap.has(key)) countryMap.set(key, { id: key, name: p.country || p.countryEn || key, count: 0 });
      countryMap.get(key).count += 1;
    });
    const countries = Array.from(countryMap.values()).sort(function (a, b) {
      return b.count - a.count || a.name.localeCompare(b.name);
    });
    setSelectOptions(
      els.country,
      countries.map(function (c) {
        return { value: c.id, label: `${c.name}（${VGA.formatNumber(c.count)}）` };
      }),
      "全部国家 / 地区"
    );

    const years = Array.from(new Set(paintings.map(function (p) { return p.year; }).filter(Boolean))).sort(function (a, b) { return a - b; });
    const yearOptions = years.map(function (year) {
      return { value: String(year), label: `${year} 年` };
    });
    setSelectOptions(els.yearFrom, yearOptions, "不限");
    setSelectOptions(els.yearTo, yearOptions, "不限");
  }

  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    state.query = params.get("q") || params.get("search") || "";
    state.museum = params.get("museum") || params.get("collection") || "";
    state.country = params.get("country") || "";
    const from = params.get("yearFrom") || params.get("from") || params.get("year") || "";
    const to = params.get("yearTo") || params.get("to") || params.get("year") || "";
    state.yearFrom = from;
    state.yearTo = to;
    state.sort = params.get("sort") || "year-asc";
    if (!["year-asc", "year-desc", "title", "museum"].includes(state.sort)) state.sort = "year-asc";

    if (els.search) els.search.value = state.query;
    if (els.museum) els.museum.value = state.museum;
    if (els.country) els.country.value = state.country;
    if (els.yearFrom) els.yearFrom.value = state.yearFrom;
    if (els.yearTo) els.yearTo.value = state.yearTo;
    if (els.sort) els.sort.value = state.sort;

    return params.get("painting");
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.query) params.set("q", state.query);
    if (state.museum) params.set("museum", state.museum);
    if (state.country) params.set("country", state.country);
    if (state.yearFrom) params.set("yearFrom", state.yearFrom);
    if (state.yearTo) params.set("yearTo", state.yearTo);
    if (state.sort && state.sort !== "year-asc") params.set("sort", state.sort);
    if (currentPaintingId) params.set("painting", currentPaintingId);
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? "?" + query : ""}`);
  }

  function hasActiveFilters() {
    return Boolean(state.query || state.museum || state.country || state.yearFrom || state.yearTo || state.sort !== "year-asc");
  }

  function getFiltered() {
    const needle = normalize(state.query);
    const from = state.yearFrom ? Number(state.yearFrom) : null;
    const to = state.yearTo ? Number(state.yearTo) : null;
    return paintings.filter(function (p) {
      if (state.museum && p.collectionId !== state.museum) return false;
      if (state.country && p.countryId !== state.country) return false;
      if (from != null && (!p.year || p.year < from)) return false;
      if (to != null && (!p.year || p.year > to)) return false;
      if (needle && !haystack(p).includes(needle)) return false;
      return true;
    });
  }

  function sortList(list) {
    const items = list.slice();
    if (state.sort === "year-asc") {
      items.sort(function (a, b) {
        return (a.year == null) - (b.year == null) || (a.year || 0) - (b.year || 0) || (a.title || "").localeCompare(b.title || "", "zh-Hans-CN");
      });
    } else if (state.sort === "year-desc") {
      items.sort(function (a, b) {
        return (a.year == null) - (b.year == null) || (b.year || 0) - (a.year || 0) || (a.title || "").localeCompare(b.title || "", "zh-Hans-CN");
      });
    } else if (state.sort === "title") {
      items.sort(function (a, b) {
        return (a.title || "").localeCompare(b.title || "", "zh-Hans-CN");
      });
    } else if (state.sort === "museum") {
      items.sort(function (a, b) {
        return (a.collection || "").localeCompare(b.collection || "", "zh-Hans-CN") || (a.year || 0) - (b.year || 0);
      });
    }
    return items;
  }

  function render() {
    const filtered = sortList(getFiltered());
    const total = filtered.length;
    visibleCount = Math.min(Math.max(visibleCount, PAGE_SIZE), Math.max(total, PAGE_SIZE));

    if (!total) {
      els.grid.innerHTML = "";
      els.grid.hidden = true;
      els.empty.hidden = false;
      els.loadWrap.hidden = true;
      els.summary.innerHTML = "<strong>0</strong> 件画作";
      els.clear.hidden = !hasActiveFilters();
      return;
    }

    els.empty.hidden = true;
    els.grid.hidden = false;
    const shown = filtered.slice(0, visibleCount);
    els.grid.innerHTML = shown
      .map(function (p) {
        const title = p.title || p.titleEn || p.id;
        const english = p.titleEn && p.titleEn !== title ? p.titleEn : "";
        const year = p.year ? String(p.year) : "年代不详";
        const museum = [p.collection, p.country].filter(Boolean).join(" · ");
        return `
          <article class="painting-card" data-id="${VGA.attr(p.id)}">
            <button class="painting-card-btn" type="button" data-painting="${VGA.attr(p.id)}" aria-label="查看《${VGA.attr(title)}》">
              <span class="painting-frame">${VGA.artImage(p)}</span>
              <span class="painting-info">
                <span class="painting-year">${VGA.esc(year)}</span>
                <span class="painting-title">${VGA.esc(title)}</span>
                ${english ? `<span class="painting-en">${VGA.esc(english)}</span>` : ""}
                <span class="painting-museum">${VGA.esc(museum || "收藏地未定")}</span>
              </span>
            </button>
          </article>`;
      })
      .join("");

    els.summary.innerHTML = `<strong>${VGA.formatNumber(total)}</strong> 件画作 · 当前显示 ${VGA.formatNumber(shown.length)} 件`;
    els.clear.hidden = !hasActiveFilters();
    els.loadWrap.hidden = shown.length >= total;
    els.loadMore.textContent = "加载更多";
    els.note.textContent = `已显示 ${VGA.formatNumber(shown.length)} / ${VGA.formatNumber(total)} 件`;
  }

  function applyFilters(resetPage) {
    if (resetPage !== false) visibleCount = PAGE_SIZE;
    state.query = els.search ? els.search.value.trim() : "";
    state.museum = els.museum ? els.museum.value : "";
    state.country = els.country ? els.country.value : "";
    state.yearFrom = els.yearFrom ? els.yearFrom.value : "";
    state.yearTo = els.yearTo ? els.yearTo.value : "";
    state.sort = els.sort ? els.sort.value : "year-asc";
    syncUrl();
    render();
  }

  function setExclusiveYear(which, value) {
    if (which === "from" && value && els.yearTo && els.yearTo.value && Number(value) > Number(els.yearTo.value)) {
      els.yearTo.value = value;
    }
    if (which === "to" && value && els.yearFrom && els.yearFrom.value && Number(value) < Number(els.yearFrom.value)) {
      els.yearFrom.value = value;
    }
  }

  /* --------------------------- modal --------------------------- */

  function openPainting(id, options) {
    const painting = paintingById.get(id);
    if (!painting) return;
    const opts = options || {};
    currentPaintingId = id;
    if (!opts.skipUrl) syncUrl();

    const title = painting.title || painting.titleEn || id;
    const english = painting.titleEn && painting.titleEn !== title ? painting.titleEn : "";
    const year = painting.year ? String(painting.year) : "年代不详";
    const location = VGA.locationLine({
      city: painting.city,
      cityEn: painting.cityEn,
      country: painting.country,
      countryEn: painting.countryEn
    });
    const mapLink =
      painting.lat != null
        ? `<a class="btn btn-outline" href="index.html?museum=${encodeURIComponent(painting.collectionId)}#map">在地图上查看</a>`
        : "";
    const commonsLink = painting.commons
      ? `<a class="btn btn-outline" href="${VGA.attr(painting.commons)}" target="_blank" rel="noopener">Wikimedia Commons ↗</a>`
      : "";
    const credit = painting.commons
      ? `图片来源：<a href="${VGA.attr(painting.commons)}" target="_blank" rel="noopener">Wikimedia Commons</a>${painting.imageLicense ? ` · ${VGA.esc(painting.imageLicense)}` : ""}。`
      : "暂无图像来源信息。";

    els.modalArt.innerHTML = painting.image
      ? `<img src="${VGA.attr(painting.image)}" alt="${VGA.attr(title)}" decoding="async">`
      : '<div class="art-placeholder">图像暂不可用</div>';
    els.modalBody.innerHTML = `
      <p class="modal-year">${VGA.esc(year)}</p>
      <h2 class="modal-title" id="modal-title">${VGA.esc(title)}</h2>
      ${english ? `<p class="modal-en">${VGA.esc(english)}</p>` : ""}
      <dl class="meta-list">
        <div><dt>收藏</dt><dd>${VGA.esc(painting.collection || "收藏地未定")}</dd></div>
        ${location ? `<div><dt>地点</dt><dd>${VGA.esc(location)}</dd></div>` : ""}
        ${painting.inventory ? `<div><dt>馆藏编号</dt><dd>${VGA.esc(painting.inventory)}</dd></div>` : ""}
        <div><dt>年代</dt><dd>${VGA.esc(year)}</dd></div>
      </dl>
      <div class="modal-actions">
        ${mapLink}
        <a class="btn btn-outline" href="${VGA.attr(painting.wikidata)}" target="_blank" rel="noopener">Wikidata ↗</a>
        ${commonsLink}
      </div>
      <p class="credit-line">${credit}</p>
    `;

    if (!els.modal.classList.contains("is-open")) {
      lastFocused = document.activeElement;
      els.modal.hidden = false;
      els.modal.classList.add("is-open");
      els.modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("modal-open");
      document.title = `${title} · 梵高地图`;
      const closeButton = els.modal.querySelector(".modal-close");
      if (closeButton) setTimeout(function () { closeButton.focus(); }, 30);
    }
  }

  function closePainting() {
    if (els.modal.hidden) return;
    els.modal.classList.remove("is-open");
    els.modal.hidden = true;
    els.modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    currentPaintingId = null;
    document.title = baseTitle;
    syncUrl();
    if (lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
  }

  function initModal() {
    if (!els.modal) return;
    els.modal.addEventListener("click", function (event) {
      if (event.target.closest("[data-close-modal]")) closePainting();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closePainting();
    });
  }

  async function boot() {
    initModal();
    try {
      const [data, museumData] = await Promise.all([
        VGA.fetchJSON("data/paintings.json"),
        VGA.fetchJSON("data/museums.json")
      ]);
      paintings = data.paintings || [];
      window.__VGA_MUSEUMS__ = museumData.museums || [];
      paintingById = new Map(paintings.map(function (p) { return [p.id, p]; }));

      buildOptions();
      const initialPainting = readUrl();

      els.search.addEventListener("input", function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { applyFilters(); }, 180);
      });
      els.museum.addEventListener("change", function () { applyFilters(); });
      els.country.addEventListener("change", function () { applyFilters(); });
      els.yearFrom.addEventListener("change", function () {
        setExclusiveYear("from", els.yearFrom.value);
        applyFilters();
      });
      els.yearTo.addEventListener("change", function () {
        setExclusiveYear("to", els.yearTo.value);
        applyFilters();
      });
      els.sort.addEventListener("change", function () { applyFilters(); });
      els.clear.addEventListener("click", function () {
        els.search.value = "";
        els.museum.value = "";
        els.country.value = "";
        els.yearFrom.value = "";
        els.yearTo.value = "";
        els.sort.value = "year-asc";
        applyFilters();
      });
      els.grid.addEventListener("click", function (event) {
        const button = event.target.closest("[data-painting]");
        if (button) openPainting(button.getAttribute("data-painting"));
      });
      els.loadMore.addEventListener("click", function () {
        visibleCount += PAGE_SIZE;
        render();
      });

      render();
      if (initialPainting && paintingById.has(initialPainting)) {
        openPainting(initialPainting, { skipUrl: true });
      }
    } catch (error) {
      console.error("[VGA] Could not load paintings:", error);
      els.summary.textContent = "画作数据加载失败";
      els.empty.hidden = false;
      els.empty.innerHTML =
        "<strong>画作数据加载失败</strong>请确认是通过本地 HTTP 服务器打开本站（例如 <code>python3 -m http.server</code>）。";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
