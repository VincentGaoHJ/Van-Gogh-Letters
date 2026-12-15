/* Single letter reader. */
(function () {
  "use strict";

  const VGA = window.VGA;

  const els = {
    eyebrow: document.getElementById("reader-eyebrow"),
    title: document.getElementById("reader-title"),
    subtitle: document.getElementById("reader-subtitle"),
    meta: document.getElementById("reader-meta"),
    tabs: document.getElementById("lang-tabs"),
    body: document.getElementById("reader-body"),
    notes: document.getElementById("notes-details"),
    notesBody: document.getElementById("notes-body"),
    notesCount: document.getElementById("notes-count"),
    textual: document.getElementById("textual-details"),
    textualBody: document.getElementById("textual-body"),
    source: document.getElementById("reader-source"),
    nav: document.getElementById("reader-nav"),
    prev: document.getElementById("reader-prev"),
    next: document.getElementById("reader-next"),
    yearLink: document.getElementById("reader-year-link")
  };

  let detail = null;
  let items = [];
  let currentLang = "translation";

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

  function correspondent(item) {
    if (item.direction === "from") return item.recipient || "";
    if (item.direction === "to") return item.sender || "";
    return "";
  }

  function readerHeading(item) {
    if (item.type === "manuscript") {
      return `相关手稿 ${item.number || item.id}`;
    }
    if (item.direction === "from") return `致${VGA.person(item.recipient)}`;
    if (item.direction === "to") return `${VGA.person(item.sender)}致梵高`;
    return `${VGA.person(item.sender)} → ${VGA.person(item.recipient)}`;
  }

  function renderMeta(item) {
    const rows = [];
    const date = VGA.date(item);
    rows.push(
      `<div><dt>日期</dt><dd>${VGA.esc(date)}${item.date && item.date !== date ? `<span class="meta-en">${VGA.esc(item.date)}</span>` : ""}</dd></div>`
    );
    if (item.place) {
      rows.push(
        `<div><dt>地点</dt><dd>${VGA.esc(VGA.place(item.place))}${VGA.place(item.place) !== item.place ? `<span class="meta-en">${VGA.esc(item.place)}</span>` : ""}</dd></div>`
      );
    }
    if (item.sender) rows.push(`<div><dt>发信人</dt><dd>${VGA.esc(VGA.person(item.sender))}</dd></div>`);
    if (item.recipient) rows.push(`<div><dt>收信人</dt><dd>${VGA.esc(VGA.person(item.recipient))}</dd></div>`);
    if (item.language) rows.push(`<div><dt>原文语言</dt><dd>${VGA.esc(VGA.LANGUAGE_ZH[item.language] || item.language)}</dd></div>`);
    els.meta.innerHTML = rows.join("");
  }

  function showError(message) {
    els.eyebrow.textContent = "Not found";
    els.title.textContent = "找不到这封信";
    els.subtitle.textContent = "";
    els.meta.innerHTML = "";
    els.tabs.innerHTML = "";
    els.body.innerHTML =
      `<div class="reader-error"><p>${VGA.esc(message)}</p><p><a href="letters.html">返回书信集 →</a></p></div>`;
    if (els.notes) els.notes.hidden = true;
    if (els.textual) els.textual.hidden = true;
    if (els.source) els.source.innerHTML = "";
    if (els.nav) els.nav.hidden = true;
    if (els.yearLink) els.yearLink.hidden = true;
  }

  function setActiveLang(lang) {
    if (!detail) return;
    const hasTranslation = Boolean(detail.translationHtml);
    const hasOriginal = Boolean(detail.originalHtml);
    if (lang === "original" && !hasOriginal) lang = hasTranslation ? "translation" : "original";
    if (lang === "translation" && !hasTranslation) lang = hasOriginal ? "original" : "translation";
    currentLang = lang;
    els.tabs.querySelectorAll("button").forEach(function (button) {
      const active = button.getAttribute("data-lang") === lang;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.setAttribute("tabindex", active ? "0" : "-1");
    });
    els.body.innerHTML = (lang === "original" ? detail.originalHtml : detail.translationHtml) || "";
    if (!els.body.innerHTML.trim()) {
      const message = !hasTranslation && !hasOriginal
        ? "此信暂无正文。"
        : lang === "original"
          ? "此信没有可显示的原文。"
          : "此信没有可显示的译文。";
      els.body.innerHTML = `<p class="reader-loading">${message}</p>`;
    }
    initNoteLinks();
  }

  function buildTabs() {
    const tabs = [];
    if (detail.translationHtml) tabs.push({ key: "translation", label: "英文译文" });
    if (detail.originalHtml) {
      tabs.push({
        key: "original",
        label: `${VGA.LANGUAGE_ZH[detail.language] || "外文"}原文`
      });
    }
    if (!tabs.length) {
      tabs.push({ key: "translation", label: "正文" });
    }
    els.tabs.innerHTML = tabs
      .map(function (tab) {
        return `<button type="button" role="tab" data-lang="${tab.key}" aria-selected="false">${VGA.esc(tab.label)}</button>`;
      })
      .join("");
    els.tabs.addEventListener("click", function (event) {
      const button = event.target.closest("[data-lang]");
      if (button) setActiveLang(button.getAttribute("data-lang"));
    });
    const initial = detail.translationHtml ? "translation" : detail.originalHtml ? "original" : "translation";
    setActiveLang(initial);
  }

  function openNotesForHash(hash, options) {
    if (!hash || !hash.startsWith("#n-")) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    if (els.notes) {
      els.notes.hidden = false;
      els.notes.open = true;
    }
    if (options && options.scroll === false) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function initNoteLinks() {
    if (!els.body) return;
    els.body.querySelectorAll('a[href^="#n-"]').forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        const hash = link.getAttribute("href");
        openNotesForHash(hash);
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
      });
    });
  }

  function renderNotes() {
    if (!detail) return;
    if (els.notesBody) els.notesBody.innerHTML = detail.notesHtml || "";
    const noteCount = els.notesBody ? els.notesBody.querySelectorAll(".note-entry").length : 0;
    if (els.notes) {
      els.notes.hidden = !detail.notesHtml;
      if (detail.notesHtml) {
        els.notes.open = false;
        if (els.notesCount) els.notesCount.textContent = noteCount ? `（${noteCount} 条）` : "";
      }
    }
    if (els.textualBody) els.textualBody.innerHTML = detail.textualNotesHtml || "";
    if (els.textual) {
      els.textual.hidden = !detail.textualNotesHtml;
      if (detail.textualNotesHtml) els.textual.open = false;
    }
  }

  function renderSource() {
    const source = detail.sourceUrl
      ? `<p><a href="${VGA.attr(detail.sourceUrl)}" target="_blank" rel="noopener">查看原始版本页面 ↗</a></p>`
      : "";
    els.source.innerHTML = `
      <p>文本来源：Leo Jansen, Hans Luijten, Nienke Bakker (eds.), <em>Vincent van Gogh – The Letters</em> (2009), Van Gogh Museum &amp; Huygens ING。按 <a href="${VGA.attr(detail.licenseUrl || "https://creativecommons.org/licenses/by-nc-sa/4.0/")}" target="_blank" rel="noopener">${VGA.esc(detail.license || "CC BY-NC-SA 4.0")}</a> 许可使用；本页的 JSON/HTML 呈现是本项目的衍生版本。</p>
      ${source}
    `;
  }

  function renderNav(item) {
    if (!els.nav) return;
    const sameType = items
      .filter(function (x) { return x.type === item.type; })
      .slice()
      .sort(compareOrder);
    const index = sameType.findIndex(function (x) { return x.id === item.id; });
    const prev = index > 0 ? sameType[index - 1] : null;
    const next = index >= 0 && index < sameType.length - 1 ? sameType[index + 1] : null;
    const isManuscript = item.type === "manuscript";
    const prevLabel = isManuscript ? "上一件" : "上一封";
    const nextLabel = isManuscript ? "下一件" : "下一封";

    function configure(anchor, neighbor, label, fallback) {
      if (!anchor) return;
      const span = anchor.querySelector("span");
      const strong = anchor.querySelector("strong");
      if (span) span.textContent = label;
      if (!neighbor) {
        anchor.classList.add("is-disabled");
        anchor.setAttribute("aria-disabled", "true");
        anchor.setAttribute("href", "#");
        if (strong) strong.textContent = fallback;
        return;
      }
      anchor.classList.remove("is-disabled");
      anchor.removeAttribute("aria-disabled");
      anchor.setAttribute("href", `letter.html?id=${encodeURIComponent(neighbor.id)}`);
      if (strong) {
        const who = correspondent(neighbor);
        strong.textContent = neighbor.type === "manuscript"
          ? neighbor.number || neighbor.id
          : `No. ${neighbor.number} · ${VGA.person(who) || VGA.date(neighbor)}`;
      }
    }

    configure(els.prev, prev, prevLabel, "已经是起点");
    configure(els.next, next, nextLabel, "已经是终点");
    els.nav.hidden = false;
  }

  function renderYearLink(item) {
    if (!els.yearLink) return;
    if (!item.year) {
      els.yearLink.hidden = true;
      return;
    }
    els.yearLink.hidden = false;
    els.yearLink.href = `paintings.html?year=${encodeURIComponent(item.year)}`;
    els.yearLink.textContent = `看看 ${item.year} 年的画作 →`;
  }

  function render(item, data) {
    const heading = readerHeading(item);
    els.eyebrow.textContent = item.type === "manuscript"
      ? `Related manuscript · ${item.number || item.id}${item.year ? " · " + item.year : ""}`
      : `Letter ${item.number} · ${item.year || "日期不详"}`;
    els.title.textContent = heading;
    els.subtitle.textContent = data.title || "";
    renderMeta(item);
    buildTabs();
    renderNotes();
    renderSource();
    renderYearLink(item);
    renderNav(item);
    document.title = `${heading} · 梵高地图`;

    const backLink = document.querySelector(".reader-head .back-link");
    if (backLink && item.type === "letter") {
      backLink.setAttribute("href", `letters.html${item.year ? `?year=${encodeURIComponent(item.year)}` : ""}`);
    }
  }

  async function boot() {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    if (!id) {
      showError("没有指定要阅读的书信编号。");
      return;
    }
    try {
      const [indexData, letterData] = await Promise.all([
        VGA.fetchJSON("data/letters-index.json"),
        VGA.fetchJSON(`data/letters/${encodeURIComponent(id)}.json`)
      ]);
      items = indexData.items || [];
      detail = letterData;
      const item = items.find(function (x) { return x.id === id; });
      if (!item) {
        showError("在书信集中找不到这封信。");
        return;
      }
      render(item, detail);
      openNotesForHash(window.location.hash);
      window.addEventListener("hashchange", function () {
        openNotesForHash(window.location.hash);
      });
    } catch (error) {
      console.error("[VGA] Could not load letter:", error);
      showError("书信数据加载失败。请确认是通过本地 HTTP 服务器打开本站。");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
