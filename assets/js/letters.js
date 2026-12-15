/* Letters index: timeline, filters and full-text search. */
(function () {
  "use strict";

  const VGA = window.VGA;
  const PAGE_SIZE = 60;

  const els = {
    direction: document.getElementById("direction-filter"),
    correspondent: document.getElementById("letter-correspondent"),
    place: document.getElementById("letter-place"),
    year: document.getElementById("letter-year"),
    includeManuscripts: document.getElementById("include-manuscripts"),
    reset: document.getElementById("letter-reset"),
    search: document.getElementById("letter-search"),
    resultCount: document.getElementById("letter-result-count"),
    searchStatus: document.getElementById("letter-search-status"),
    timeline: document.getElementById("letter-timeline"),
    empty: document.getElementById("letters-empty"),
    loadWrap: document.getElementById("letters-load-more-wrap"),
    loadMore: document.getElementById("letters-load-more"),
    note: document.getElementById("letters-note")
  };

  const state = {
    query: "",
    direction: "",
    correspondent: "",
    place: "",
    year: "",
    includeManuscripts: false
  };

  let items = [];
  let visibleCount = PAGE_SIZE;
  let searchTexts = null;
  let searchPromise = null;
  let searchFailed = false;
  let searchTimer = null;
  let statusTimer = null;

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function compareOrder(a, b) {
    const aa = Array.isArray(a.order) ? a.order : [];
    const bb = Array.isArray(b.order) ? b.order : [];
    for (let i = 0; i < Math.max(aa.length, bb.length); i += 1) {
      if (aa[i] === bb[i]) continue;
      if (typeof aa[i] === "number" && typeof bb[i] === "number") return aa[i] - bb[i];
      return String(aa[i] || "").localeCompare(String(bb[i] || ""));
    }
    return String(a.id).localeCompare(String(b.id));
  }

  function compareChronological(a, b) {
    const ay = a.year == null ? 9999 : a.year;
    const by = b.year == null ? 9999 : b.year;
    if (ay !== by) return ay - by;
    const ad = a.dateISO || "";
    const bd = b.dateISO || "";
    if (ad !== bd) return ad.localeCompare(bd);
    return compareOrder(a, b);
  }

  function correspondent(item) {
    if (item.direction === "from") return item.recipient || "";
    if (item.direction === "to") return item.sender || "";
    return "";
  }

  function markerLabel(item) {
    const c = correspondent(item);
    return c ? VGA.person(c) : "未知";
  }

  function sortByFrequency(valueFn) {
    const counts = new Map();
    items.forEach(function (item) {
      const value = valueFn(item);
      if (!value) return;
      counts.set(value, (counts.get(value) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(function (a, b) {
        return b[1] - a[1] || String(a[0]).localeCompare(String(b[0]));
      })
      .map(function (entry) { return entry[0]; });
  }

  function setOptions(select, values, labelFn, placeholder) {
    if (!select) return;
    const html = [`<option value="">${VGA.esc(placeholder)}</option>`]
      .concat(
        values.map(function (value) {
          return `<option value="${VGA.attr(value)}">${VGA.esc(labelFn(value))}</option>`;
        })
      )
      .join("");
    select.innerHTML = html;
  }

  function buildOptions() {
    const correspondents = sortByFrequency(correspondent);
    setOptions(els.correspondent, correspondents, function (name) {
      return VGA.person(name);
    }, "全部通信对象");

    const places = sortByFrequency(function (item) { return item.place; });
    setOptions(els.place, places, function (place) {
      return VGA.place(place);
    }, "全部地点");

    const years = Array.from(
      new Set(items.map(function (item) { return item.year; }).filter(Boolean))
    ).sort(function (a, b) { return a - b; });
    setOptions(els.year, years.map(String), function (year) {
      return `${year} 年`;
    }, "全部年份");
  }

  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    if (els.search) els.search.value = params.get("q") || params.get("search") || "";
    if (els.year) els.year.value = params.get("year") || "";
    if (els.place) els.place.value = params.get("place") || "";
    if (els.correspondent) els.correspondent.value = params.get("person") || params.get("correspondent") || "";
    if (els.includeManuscripts) els.includeManuscripts.checked = params.get("manuscripts") === "1" || params.get("manuscripts") === "true";

    state.query = els.search ? els.search.value.trim() : "";
    state.direction = params.get("direction") || "";
    if (!["", "from", "to"].includes(state.direction)) state.direction = "";
    state.correspondent = els.correspondent ? els.correspondent.value : "";
    state.place = els.place ? els.place.value : "";
    state.year = els.year ? els.year.value : "";
    state.includeManuscripts = els.includeManuscripts ? els.includeManuscripts.checked : false;

    setDirectionButtons();
  }

  function setDirectionButtons() {
    if (!els.direction) return;
    els.direction.querySelectorAll("button").forEach(function (button) {
      button.classList.toggle("is-active", button.getAttribute("data-direction") === state.direction);
    });
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.query) params.set("q", state.query);
    if (state.year) params.set("year", state.year);
    if (state.place) params.set("place", state.place);
    if (state.correspondent) params.set("person", state.correspondent);
    if (state.direction) params.set("direction", state.direction);
    if (state.includeManuscripts) params.set("manuscripts", "1");
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? "?" + query : ""}`);
  }

  function haystack(item) {
    return normalize(
      [
        item.title,
        item.number,
        item.sender,
        VGA.person(item.sender),
        item.recipient,
        VGA.person(item.recipient),
        item.place,
        VGA.place(item.place),
        item.date,
        item.year,
        item.collected,
        item.snippet
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function getFiltered() {
    const needle = normalize(state.query);
    return items.filter(function (item) {
      if (!state.includeManuscripts && item.type === "manuscript") return false;
      if (state.direction && item.direction !== state.direction) return false;
      if (state.correspondent && correspondent(item) !== state.correspondent) return false;
      if (state.place && item.place !== state.place) return false;
      if (state.year && String(item.year) !== state.year) return false;
      if (!needle) return true;
      if (haystack(item).includes(needle)) return true;
      if (searchTexts && searchTexts[item.id] && searchTexts[item.id].includes(needle)) return true;
      return false;
    });
  }

  function groupByYear(list) {
    const groups = [];
    const byYear = new Map();
    list.forEach(function (item) {
      const key = item.year == null ? "unknown" : String(item.year);
      let group = byYear.get(key);
      if (!group) {
        group = { key: key, label: item.year == null ? "年代不详" : `${item.year}`, items: [] };
        byYear.set(key, group);
        groups.push(group);
      }
      group.items.push(item);
    });
    return groups;
  }

  function render() {
    const filtered = getFiltered().slice().sort(compareChronological);
    const total = filtered.length;
    visibleCount = Math.min(Math.max(visibleCount, PAGE_SIZE), Math.max(total, PAGE_SIZE));
    const shown = filtered.slice(0, visibleCount);

    if (!total) {
      els.timeline.innerHTML = "";
      els.empty.hidden = false;
      els.loadWrap.hidden = true;
      els.resultCount.innerHTML = "<strong>0</strong> 条结果";
      return;
    }

    els.empty.hidden = true;
    const groups = groupByYear(shown);
    els.timeline.innerHTML = groups
      .map(function (group) {
        const cards = group.items
          .map(function (item) {
            const title = VGA.esc(VGA.person(correspondent(item)) || "未知");
            const date = VGA.date(item);
            const place = item.place ? VGA.place(item.place) : "";
            const type = item.type === "manuscript" ? '<span class="letter-type">相关手稿</span>' : "";
            return `
              <a class="letter-card" href="letter.html?id=${encodeURIComponent(item.id)}" aria-label="第 ${VGA.attr(item.number)} 号，${VGA.attr(date)}，${title}">
                <span class="letter-card-top">
                  <span class="letter-number">No. ${VGA.esc(item.number)}</span>
                  ${type}
                  <span class="letter-date">${VGA.esc(date)}</span>
                  ${place ? `<span class="letter-place">${VGA.esc(place)}</span>` : ""}
                </span>
                <span class="letter-route">${VGA.route(item)}</span>
                <span class="letter-snippet">${VGA.esc(item.snippet || "")}</span>
              </a>`;
          })
          .join("");
        return `
          <section class="letter-year" aria-label="${VGA.attr(group.label)} 年书信">
            <div class="letter-year-head">
              <h2 class="letter-year-title">${VGA.esc(group.label)}</h2>
              <span class="letter-year-count">${VGA.formatNumber(group.items.length)} 条</span>
            </div>
            <div class="letter-cards">${cards}</div>
          </section>`;
      })
      .join("");

    els.resultCount.innerHTML = `<strong>${VGA.formatNumber(total)}</strong> 条结果 · 当前显示 ${VGA.formatNumber(shown.length)} 条`;
    els.loadWrap.hidden = shown.length >= total;
    els.note.textContent = `已显示 ${VGA.formatNumber(shown.length)} / ${VGA.formatNumber(total)} 条`;
  }

  function applyFilters(resetPage) {
    if (resetPage !== false) visibleCount = PAGE_SIZE;
    state.query = els.search ? els.search.value.trim() : "";
    state.correspondent = els.correspondent ? els.correspondent.value : "";
    state.place = els.place ? els.place.value : "";
    state.year = els.year ? els.year.value : "";
    state.includeManuscripts = els.includeManuscripts ? els.includeManuscripts.checked : false;
    syncUrl();
    render();
  }

  /* ------------------------- full-text index ------------------------- */

  function setStatus(message) {
    if (!els.searchStatus) return;
    if (statusTimer) clearTimeout(statusTimer);
    if (!message) {
      els.searchStatus.hidden = true;
      els.searchStatus.textContent = "";
      return;
    }
    els.searchStatus.hidden = false;
    els.searchStatus.textContent = message;
  }

  function ensureSearchIndex() {
    if (searchTexts) return Promise.resolve(searchTexts);
    if (searchFailed) return Promise.resolve(null);
    if (searchPromise) return searchPromise;
    setStatus("正在加载全文索引…（当前先匹配标题与人物信息）");
    searchPromise = VGA.fetchJSON("data/letters-search.json")
      .then(function (data) {
        const texts = data.texts || {};
        const normalized = {};
        Object.keys(texts).forEach(function (id) {
          normalized[id] = normalize(texts[id]);
        });
        searchTexts = normalized;
        searchPromise = null;
        setStatus("全文搜索已启用");
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(function () { setStatus(""); }, 2400);
        return searchTexts;
      })
      .catch(function (error) {
        console.warn("[VGA] Could not load full-text search index:", error);
        searchFailed = true;
        searchPromise = null;
        setStatus("全文索引加载失败，当前仅匹配标题、人物与地点。");
        return null;
      });
    return searchPromise;
  }

  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      const query = els.search ? els.search.value.trim() : "";
      if (query.length >= 2 && !searchTexts && !searchFailed) {
        ensureSearchIndex().then(function () {
          applyFilters();
        });
      }
      applyFilters();
    }, 200);
  }

  async function boot() {
    try {
      const data = await VGA.fetchJSON("data/letters-index.json");
      items = data.items || [];
      buildOptions();
      readUrl();

      if (els.search) els.search.addEventListener("input", onSearchInput);
      if (els.correspondent) els.correspondent.addEventListener("change", function () { applyFilters(); });
      if (els.place) els.place.addEventListener("change", function () { applyFilters(); });
      if (els.year) els.year.addEventListener("change", function () { applyFilters(); });
      if (els.includeManuscripts) els.includeManuscripts.addEventListener("change", function () { applyFilters(); });
      if (els.direction) {
        els.direction.addEventListener("click", function (event) {
          const button = event.target.closest("[data-direction]");
          if (!button) return;
          state.direction = button.getAttribute("data-direction") || "";
          setDirectionButtons();
          applyFilters();
        });
      }
      if (els.reset) {
        els.reset.addEventListener("click", function () {
          if (els.search) els.search.value = "";
          if (els.correspondent) els.correspondent.value = "";
          if (els.place) els.place.value = "";
          if (els.year) els.year.value = "";
          if (els.includeManuscripts) els.includeManuscripts.checked = false;
          state.direction = "";
          setDirectionButtons();
          applyFilters();
        });
      }
      if (els.loadMore) {
        els.loadMore.addEventListener("click", function () {
          visibleCount += PAGE_SIZE;
          render();
        });
      }

      render();
      if (state.query.length >= 2) {
        ensureSearchIndex().then(function () { applyFilters(); });
      }
    } catch (error) {
      console.error("[VGA] Could not load letters:", error);
      if (els.resultCount) els.resultCount.textContent = "书信数据加载失败";
      if (els.empty) {
        els.empty.hidden = false;
        els.empty.innerHTML =
          "<strong>书信数据加载失败</strong>请确认是通过本地 HTTP 服务器打开本站（例如 <code>python3 -m http.server</code>）。";
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
