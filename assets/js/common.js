/* Shared helpers for Van Gogh Atlas pages. */
(function () {
  "use strict";

  const VGA = (window.VGA = window.VGA || {});

  VGA.esc = function (value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  };

  VGA.attr = VGA.esc;

  VGA.formatNumber = function (value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return String(value == null ? "" : value);
    return new Intl.NumberFormat("zh-CN").format(num);
  };

  VGA.qs = function (selector, root) {
    return (root || document).querySelector(selector);
  };

  VGA.qsa = function (selector, root) {
    return Array.from((root || document).querySelectorAll(selector));
  };

  VGA.fetchJSON = async function (url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return response.json();
  };

  /* ------------------------------------------------------------------
   * Chinese display names for the most frequent places and people in the
   * correspondence. The source metadata remains in English.
   * ------------------------------------------------------------------ */
  VGA.PLACE_ZH = {
    "The Hague": "海牙",
    "Arles": "阿尔勒",
    "Nuenen": "纽嫩",
    "Paris": "巴黎",
    "Saint-Rémy-de-Provence": "圣雷米",
    "Saint-Rémy": "圣雷米",
    "Etten": "埃滕",
    "Amsterdam": "阿姆斯特丹",
    "London": "伦敦",
    "Antwerp": "安特卫普",
    "Auvers-sur-Oise": "奥维尔",
    "Nieuw-Amsterdam": "新阿姆斯特丹",
    "Isleworth": "艾尔沃斯",
    "Dordrecht": "多德雷赫特",
    "Ramsgate": "拉姆斯盖特",
    "Brussels": "布鲁塞尔",
    "Hoogeveen": "霍赫芬",
    "Cuesmes": "屈埃姆",
    "Pont-Aven": "蓬塔旺",
    "Le Pouldu": "勒普尔杜",
    "Wasmes": "瓦姆",
    "Eindhoven": "埃因霍温",
    "Marseille": "马赛",
    "Welwyn": "韦林",
    "Helvoirt": "赫尔福尔特",
    "Cassis": "卡西斯",
    "Laken": "拉肯",
    "Utrecht": "乌得勒支",
    "Les-Saintes-Maries-de-la-Mer": "圣玛丽德拉梅尔",
    "Belle-Île-en-Mer": "美丽岛",
    "Guelma": "盖尔马",
    "Winschoten": "温斯霍滕",
    "Holbaekgaard": "霍尔拜克高",
    "Paris/Amsterdam": "巴黎 / 阿姆斯特丹",
    "Amsterdam/Breda/Paris": "阿姆斯特丹 / 布雷达 / 巴黎"
  };

  VGA.PERSON_ZH = {
    "Vincent van Gogh": "文森特·梵高",
    "Theo van Gogh": "提奥·梵高",
    "Theo van Gogh and Jo van Gogh-Bonger": "提奥与乔·梵高",
    "Jo van Gogh-Bonger": "乔·梵高-邦格",
    "Theodorus van Gogh and Anna van Gogh-Carbentus": "特奥多鲁斯与安娜·梵高",
    "Theodorus van Gogh and  Anna van Gogh-Carbentus": "特奥多鲁斯与安娜·梵高",
    "Anna van Gogh-Carbentus": "安娜·梵高-卡本图斯",
    "Anna van Gogh": "安娜·梵高",
    "Anna van Gogh and Willemien van Gogh": "安娜与威廉明娜·梵高",
    "Willemien van Gogh": "威廉明娜·梵高",
    "Anthon van Rappard": "安东·范·拉帕德",
    "Emile Bernard": "埃米尔·贝尔纳",
    "Paul Gauguin": "保罗·高更",
    "Paul Signac": "保罗·西涅克",
    "John Peter Russell": "约翰·彼得·罗素",
    "Joseph Roulin": "约瑟夫·鲁林",
    "Joseph Ginoux": "约瑟夫·吉努",
    "Marie Ginoux-Julien": "玛丽·吉努-朱利安",
    "Joseph Ginoux and Marie Ginoux-Julien": "约瑟夫与玛丽·吉努",
    "Anton Kerssemakers": "安东·克瑟梅克斯",
    "Willem van Stockum and Caroline van Stockum-Haanebeek": "威廉与卡罗琳·范·斯托克姆",
    "Caroline van Stockum-Haanebeek": "卡罗琳·范·斯托克姆-哈内贝克",
    "Michiel de Zwart": "米希尔·德·兹瓦特",
    "Arnold Koning": "阿诺德·科宁",
    "Hendrik Verzijl": "亨德里克·维泽尔",
    "Hermanus Tersteeg": "赫尔马努斯·特斯泰格",
    "Betsy Tersteeg": "贝齐·特斯泰格",
    "Cornelis Marinus van Gogh": "科内利斯·马里努斯·梵高",
    "Octave Maus": "奥克塔夫·莫斯",
    "Horace Mann Livens": "霍勒斯·曼·利文斯",
    "Théophile Peyron": "泰奥菲勒·佩龙",
    "Paul-Eugène Milliet": "保罗-欧仁·米利埃",
    "Christian Mourier-Petersen": "克里斯蒂安·穆里耶-彼得森",
    "Eugène Boch": "欧仁·博赫",
    "Anna van Gogh-Carbentus and Theo van Gogh": "安娜·梵高-卡本图斯与提奥·梵高"
  };

  VGA.LANGUAGE_ZH = {
    nl: "荷兰语",
    fr: "法语",
    en: "英语"
  };

  VGA.place = function (name) {
    return VGA.PLACE_ZH[name] || name || "";
  };

  VGA.person = function (name) {
    return VGA.PERSON_ZH[name] || name || "";
  };

  VGA.cityName = function (museum) {
    let city = (museum && (museum.cityEn || museum.city)) || "";
    if (!city) return "";
    city = city.replace(/^City of /i, "");
    const arrondissement = city.match(/^\d+(?:st|nd|rd|th) arrondissement of (.+)$/i);
    if (arrondissement) city = arrondissement[1];
    const overrides = {
      "Manhattan": "New York",
      "District 1": "Zürich",
      "City of Westminster": "London"
    };
    return overrides[city] || city;
  };

  VGA.locationLine = function (museum) {
    const city = VGA.cityName(museum);
    const country = (museum && (museum.country || museum.countryEn)) || "";
    return [city, country].filter(Boolean).join(" · ");
  };

  VGA.date = function (item) {
    if (!item) return "";
    if (item.datePrecision === "day" && item.dateISO && item.dateISO.length >= 10) {
      const parts = item.dateISO.split("-");
      return `${Number(parts[0])}年${Number(parts[1])}月${Number(parts[2])}日`;
    }
    if (item.datePrecision === "month" && item.dateISO && item.dateISO.length >= 7) {
      const parts = item.dateISO.split("-");
      return `${Number(parts[0])}年${Number(parts[1])}月`;
    }
    if (item.year) return `${item.year}年`;
    return item.date || "日期未知";
  };

  VGA.correspondent = function (item) {
    if (!item) return "";
    if (item.direction === "from") return item.recipient || "";
    if (item.direction === "to") return item.sender || "";
    return "";
  };

  VGA.route = function (item) {
    if (!item) return "";
    if (item.direction === "from") {
      return `文森特·梵高 <span class="route-arrow">→</span> ${VGA.esc(VGA.person(item.recipient))}`;
    }
    if (item.direction === "to") {
      return `${VGA.esc(VGA.person(item.sender))} <span class="route-arrow">→</span> 文森特·梵高`;
    }
    return `${VGA.esc(VGA.person(item.sender))} <span class="route-arrow">→</span> ${VGA.esc(VGA.person(item.recipient))}`;
  };

  VGA.artImage = function (painting, options) {
    const opts = options || {};
    const alt = VGA.esc(opts.alt || painting.title || painting.titleEn || "梵高的画作");
    const loading = opts.eager ? "eager" : "lazy";
    if (!painting.image) {
      return '<span class="art-placeholder" aria-hidden="true">图像暂不可用</span>';
    }
    const src = VGA.attr(painting.image);
    const cls = opts.className ? ` class="${VGA.attr(opts.className)}"` : "";
    return `<img${cls} src="${src}" alt="${alt}" loading="${loading}" decoding="async">`;
  };

  VGA.setImageFallback = function () {
    document.addEventListener(
      "error",
      function (event) {
        const img = event.target;
        if (!img || img.tagName !== "IMG") return;
        const frame = img.closest(".painting-frame, .modal-art, .detail-thumb, .feature-frame, .preview-thumb");
        if (frame) frame.classList.add("is-broken");
        img.style.display = "none";
      },
      true
    );
  };

  VGA.metaPromise = Promise.all([
    VGA.fetchJSON("data/paintings-meta.json"),
    VGA.fetchJSON("data/letters-meta.json")
  ])
    .then(function (results) {
      const paintings = results[0];
      const letters = results[1];
      const stats = {
        paintings: paintings.paintings.total,
        paintingsWithImage: paintings.paintings.withImage,
        museums: paintings.paintings.mappedMuseums,
        collections: paintings.paintings.collections,
        countries: paintings.paintings.countries,
        locatedPaintings: paintings.paintings.withLocation,
        unlocatedPaintings: paintings.paintings.total - paintings.paintings.withLocation,
        letters: letters.letters.total,
        manuscripts: letters.letters.manuscripts,
        fromVincent: letters.letters.fromVincent,
        toVincent: letters.letters.toVincent,
        letterPlaces: letters.letters.places
      };
      document.querySelectorAll("[data-stat]").forEach(function (el) {
        const key = el.getAttribute("data-stat");
        if (Object.prototype.hasOwnProperty.call(stats, key)) {
          el.textContent = VGA.formatNumber(stats[key]);
        }
      });
      return { paintings: paintings, letters: letters, stats: stats };
    })
    .catch(function (error) {
      console.warn("[VGA] Could not load metadata:", error);
      return null;
    });

  /* ------------------------------------------------------------------
   * Header behaviour shared by every page.
   * ------------------------------------------------------------------ */
  function initHeader() {
    const header = document.getElementById("site-header");
    const nav = document.getElementById("site-nav");
    const toggle = document.getElementById("nav-toggle");

    if (header) {
      const onScroll = function () {
        header.classList.toggle("is-scrolled", window.scrollY > 28);
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }

    if (nav && toggle) {
      const close = function () {
        nav.classList.remove("is-open");
        header && header.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
      };
      toggle.addEventListener("click", function () {
        const open = nav.classList.toggle("is-open");
        header && header.classList.toggle("nav-open", open);
        toggle.setAttribute("aria-expanded", String(open));
      });
      nav.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", close);
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") close();
      });
      document.addEventListener("click", function (event) {
        if (!nav.contains(event.target) && !toggle.contains(event.target)) close();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initHeader();
      VGA.setImageFallback();
    });
  } else {
    initHeader();
    VGA.setImageFallback();
  }
})();
