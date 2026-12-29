/* ============================================================
   Painting Whisper — logic
   یک چرخشِ روزانه و قطعی: هیچ نقاشی‌ای دوبار پشت‌سرهم تکرار نمی‌شود.
   منبع داده: data.js (اسناد موزه‌ی هنر شیکاگو + تصاویر عمومی)
   ============================================================ */
(async function () {
  "use strict";

  var DAILY = window.ARTWORKS || [];
  var ART = DAILY.slice();
  var refreshArchiveCatalog = null;
  var channelPage = document.body.classList.contains("channel-page");

  /* ---------- تاریخ (به وقت تهران) ---------- */
  var TZ = "Asia/Tehran";
  function parts(loc, d, opt) {
    var o = {}; opt.timeZone = TZ;
    new Intl.DateTimeFormat(loc, opt).formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function faDate(d) {
    var p = parts("fa-IR-u-ca-persian", d, { day: "numeric", month: "long", year: "numeric" });
    return p.day + " " + p.month + " " + p.year;
  }
  function enDate(d) {
    var p = parts("en-GB", d, { day: "numeric", month: "long", year: "numeric" });
    return p.day + " " + p.month + " " + p.year;
  }

  /* ---------- انتخابِ روز: هر ۲۴ ساعت (نیمه‌شب تهران) یک تابلوی بعدی ---------- */
  function dayNumber(d) {
    var p = parts("en-US", d, { day: "numeric", month: "numeric", year: "numeric" });
    return Math.floor(Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000);
  }
  function pickOfDay(n) {
    return ((n % DAILY.length) + DAILY.length) % DAILY.length;
  }

  if (!ART.length) {
    var failed = document.getElementById("feature") || document.getElementById("archive-grid");
    if (failed) failed.textContent = "داده‌های گالری بارگذاری نشد؛ صفحه را دوباره بارگذاری کنید.";
    return;
  }
  function artworkImage(img, key) {
    var record = ART.find(function (item) { return item.key === key; });
    img.onerror = function () {
      if (record && ["telegram","manual"].includes(record.source_kind)) { img.onerror = null; img.alt += " — تصویر در دسترس نیست"; return; }
      img.onerror = function () { img.onerror = null; img.alt += " — تصویر در دسترس نیست"; };
      img.removeAttribute("srcset");img.removeAttribute("sizes");
      img.src = "thumbs/" + key + ".webp";
    };
    img.decoding = 'async';
    if (record && record.responsive_sources) {
      img.srcset = record.responsive_sources.map(function(source) { return source.src + ' ' + source.width + 'w'; }).join(', ');
      img.sizes = '(max-width: 760px) calc(100vw - 48px), (max-width: 1100px) 48vw, 600px';
      img.width = record.image_width; img.height = record.image_height;
    }
    img.src = record && record.image_file ? record.image_file : "web_images/" + key + ".webp";
  }
  var today = new Date();
  var dn = dayNumber(today);
  var idx = pickOfDay(dn);
  var art = DAILY[idx] || ART[0];
  var todayKey = art ? art.key : null;

  /* هنگام گذر از نیمه‌شب تهران صفحه خودکار تازه می‌شود */
  (function () {
    var last = dn;
    setInterval(function () {
      if (dayNumber(new Date()) !== last) location.reload();
    }, 30000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && dayNumber(new Date()) !== last) location.reload();
    });
  })();

  /* ---------- ابزار رندر ---------- */
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  var onViewFa = { true: "در تالارِ موزه", false: "در انبارِ موزه (نمایش ندارد)" };

  function artistName(a) { return a.artist_name_fa || a.artist_fa.split(" (")[0]; }
  function nationalityTag(a, linked) {
    if (!a.nationality_fa) return "";
    var label = esc(a.nationality_fa);
    if (!linked) return '<span class="nationality-tag" aria-label="ملیت هنرمند: ' + label + '">' + label + '</span>';
    return '<a class="nationality-tag" href="archive.html?v=cinema-20261228-1&amp;nationality=' + encodeURIComponent(a.nationality_fa) + '" aria-label="فیلتر آرشیو بر اساس ملیت: ' + label + '">' + label + '</a>';
  }
  function factsDl(a) {
    var facts = el("dl", "facts");
    [
      ["هنرمند", artistName(a)],
      ["سال", a.year_fa],
      ["تکنیک", a.medium_fa],
      ["ابعاد", a.dims_fa],
      ["مجموعهٔ نگهدارنده", a.location_fa || ""]
    ].filter(function (f) { return typeof f[1] === "string" && f[1].trim(); }).forEach(function (f) {
      var row = el("div", "fact");
      row.appendChild(el("dt", null, f[0]));
      row.appendChild(el("dd", f[0] === "هنرمند" ? "artist-identity" : null, esc(f[1])));
      facts.appendChild(row);
    });
    return facts;
  }
  function artworkCredit(a) {
    var note = "یادداشت تحریریه";
    if (a.source_url) note += ' · <a target="_blank" rel="noopener noreferrer" href="' + esc(a.source_url) + '">منبع: ' + esc(a.source_name || 'معرفی تابلو') + '</a>';
    return note;
  }
  function yearValue(a) {
    var match = a.en_year.match(/\d{4}/);
    return match ? Number(match[0]) : Infinity;
  }
  function artworkLink(a) { return ["telegram","manual"].includes(a.source_kind) ? "channel.html?id=" + encodeURIComponent(a.key) : "art/" + encodeURIComponent(a.key) + "/"; }
  function artworkActions(a) {
    var actions = el("div", "art-actions");
    var link = el("a", "utility-btn", window.pwIcon(channelPage ? "arrow-left" : "image") + (channelPage ? "بازگشت به آرشیو" : "صفحهٔ تابلو"));
    link.href = channelPage ? "archive.html" : artworkLink(a);
    var share = el("button", "utility-btn", window.pwIcon("share-2") + "اشتراک‌گذاری");
    share.type = "button"; share.dataset.shareKey = a.key; share.dataset.shareTitle = a.fa;
    actions.append(link, share); return actions;
  }
  function styleTags(a, linked) {
    return a.styles_fa.map(function (style) {
      var label = esc(style);
      if (!linked) return '<span class="chip">' + label + '</span>';
      return '<a class="chip" href="archive.html?v=cinema-20261228-1&amp;style=' + encodeURIComponent(style) + '" aria-label="فیلتر آرشیو بر اساس سبک: ' + label + '">' + label + '</a>';
    }).join("");
  }
  function chipsRow(a) {
    var styles = el("div", "styles-row", nationalityTag(a, true) + styleTags(a, true));
    styles.setAttribute("aria-label", "ملیت و سبک نقاشی");
    return styles;
  }
  function styleReferences(a) {
    if (!(a.style_sources || []).length) return document.createDocumentFragment();
    var details = el("details", "style-sources");
    details.appendChild(el("summary", null, "منابع سبک"));
    var list = el("ul");
    (a.style_sources || []).forEach(function(source) {
      var item = el("li"); var link = el("a");
      link.textContent = source.title; link.href = source.url; link.target = "_blank"; link.rel = "noopener noreferrer";
      item.appendChild(link); list.appendChild(item);
    });
    details.appendChild(list); return details;
  }
  function quoteCredit(q) {
    var credit = el("p", "quote-credit");
    credit.appendChild(el("span", null, "— " + esc(q.by) + " · ترجمهٔ فارسی · "));
    var source = el("a", null, "منبع نقل‌قول");
    source.href = q.url; source.target = "_blank"; source.rel = "noopener noreferrer";
    source.title = q.source; credit.appendChild(source);
    return credit;
  }
  function quoteForArtwork(a) {
    var pool = window.ARTIST_QUOTES.filter(function(q) { return q.artist_en === a.artist_en; });
    if (!pool.length) pool = window.ARTIST_QUOTES;
    return pool[Math.max(0, ART.indexOf(a)) % pool.length];
  }
  function whisperBox(a) {
    var q = quoteForArtwork(a);
    var w = el("div", "whisper");
    w.appendChild(el("span", "whisper-label", "زمزمه‌ای از هنرمندان"));
    w.appendChild(el("p", null, "«" + esc(q.q) + "»"));
    w.appendChild(quoteCredit(q));
    return w;
  }
  function paletteRow(a) {
    if (!a.palette.length) return document.createDocumentFragment();
    var pal = el("div", "palette-row");
    pal.appendChild(el("span", "pr-label", "پالتِ رنگِ تابلو:"));
    var sw = el("div", "swatches");
    a.palette.forEach(function (c) {
      var s = el("span", "swatch");
      s.style.background = c;
      s.title = c;
      sw.appendChild(s);
    });
    pal.appendChild(sw);
    return pal;
  }

  /* ---------- صفحه‌ی امروز ---------- */
  function renderFeature(a, dayNo) {
    var host = document.getElementById("feature");
    if (!host) return;
    host.innerHTML = "";

    var grid = el("div", "wrap feature-grid");

    // قاب
    var fig = el("figure", "art-frame-wrap");
    fig.style.margin = "0";
    var frame = el("div", "art-frame");
    var mat = el("div", "mat");
    var img = document.createElement("img");
    artworkImage(img, a.key);
    img.alt = a.fa + " — " + a.artist_fa;
    img.loading = "eager";
    img.fetchPriority = "high";
    mat.appendChild(img);
    frame.appendChild(mat);
    var cap = el("figcaption", "fig-cap",
      "<b>" + esc(a.fa) + "</b> · " + esc([a.artist_fa, a.year_fa].filter(Boolean).join(" · ")));
    fig.appendChild(frame);
    fig.appendChild(cap);
    grid.appendChild(fig);

    // کارت اطلاعات
    var card = el("div", "info-card");
    card.appendChild(el(channelPage ? "h1" : "h2", "title-fa", esc(a.fa)));
    card.appendChild(el("p", "title-en", esc([a.en, a.artist_en].filter(Boolean).join(" · "))));
    var context = el("div", "art-context");
    context.appendChild(el("span", "badge-day", channelPage ? (a.source_kind === "manual" ? "از گالری" : "از کانال") : "نقاشیِ امروز"));
    if (!channelPage) context.appendChild(el("span", "paint-no", "تابلوِ شمارهٔ " + ((dayNo % DAILY.length) + 1) + " از " + DAILY.length));
    card.appendChild(context);
    card.appendChild(factsDl(a));
    card.appendChild(chipsRow(a));
    card.appendChild(el("p", "desc", esc(a.desc_fa)));
    card.appendChild(el("p", "credit-note", artworkCredit(a)));
    card.appendChild(whisperBox(a));
    card.appendChild(paletteRow(a));
    card.appendChild(artworkActions(a));


    card.appendChild(styleReferences(a));
    grid.appendChild(card);
    host.appendChild(grid);
  }

  /* ---------- قفسه (۴ اثرِ دیگر) ---------- */
  function renderShelf(a) {
    var grid = document.getElementById("shelf-grid");
    if (!grid) return;
    grid.innerHTML = "";
    var others = ART.filter(function (x) { return x.key !== a.key; });
    var shift = dn % others.length;
    for (var i = 0; i < Math.min(4, others.length); i++) {
      var x = others[(shift + i) % others.length];
      var link = el("a", "mini");
      link.href = "archive.html?v=cinema-20261228-1#art-" + x.key;
      link.innerHTML =
        '<span class="mini-frame"><img src="' + esc(x.thumb_file || 'thumbs/' + x.key + '.webp') + '" alt="' + esc(x.fa) + '" loading="lazy"></span>' +
        '<span class="mini-date">' + esc(x.year_fa) + "</span>" +
        '<span class="mini-title">' + esc(x.fa) + "</span>" +
        '<span class="mini-artist">' + esc(artistName(x)) + "</span>" + '<span class="arch-styles mini-tags">' + nationalityTag(x, false) + styleTags(x, false) + "</span>";
      grid.appendChild(link);
    }
  }

  /* ---------- گفتاوردِ روز ---------- */
  var QUOTES = window.ARTIST_QUOTES;

  function renderQuote(dayNo) {
    var qe = document.getElementById("daily-quote");
    var be = document.getElementById("daily-quote-by");
    if (!qe) return;
    var q = QUOTES[dayNo % QUOTES.length];
    if (q.q === quoteForArtwork(art).q) q = QUOTES[(dayNo + 1) % QUOTES.length];
    qe.textContent = "«" + q.q + "»";
    be.replaceChildren(...quoteCredit(q).childNodes);
  }

  /* ---------- اجرای صفحه‌ی اصلی ---------- */
  var faEl = document.getElementById("fa-date");
  var geEl = document.getElementById("greg-date");
  if (faEl) faEl.textContent = faDate(today);
  if (geEl) geEl.textContent = enDate(today);

  if (document.getElementById("feature")) {
    if (channelPage) {
      var pageKey = new URLSearchParams(location.search).get("id") || "";
      var channelArt = ART.find(function(item) { return ["telegram","manual"].includes(item.source_kind) && item.key === pageKey; });
      if (!channelArt && window.PW_getChannelArtwork) {
        var loading = el('p','wrap empty-note','در حال دریافت تابلو…');loading.setAttribute('role','status');document.getElementById('feature').appendChild(loading);
        channelArt = await window.PW_getChannelArtwork(pageKey);
      }
      if (channelArt) {
        if (!ART.some(function(item) { return item.key === channelArt.key; })) ART.push(channelArt);
        document.title = channelArt.fa + " | Painting Whisper";
        renderFeature(channelArt, dn);
        if (channelArt.images && channelArt.images.length > 1) {
          var extra = el("section", "wrap channel-images");
          extra.appendChild(el("h2", null, "تصاویر دیگرِ این تابلو"));
          channelArt.images.slice(1).forEach(function(src, n) { var image = document.createElement("img"); image.src = src; image.alt = channelArt.fa + " — تصویر " + (n + 2).toLocaleString("fa-IR"); image.loading = "lazy"; extra.appendChild(image); });
          document.getElementById("feature").after(extra);
        }
      } else {
        var unavailable = el("div", "wrap empty-note", "این تابلو فعلاً در دسترس نیست. ");
        var archiveLink = el("a", null, "بازگشت به آرشیو"); archiveLink.href = "archive.html"; unavailable.appendChild(archiveLink);
        document.getElementById("feature").replaceChildren(unavailable);
      }
    } else {
      renderFeature(art, dn);
      renderShelf(art);
      renderQuote(dn);
    }
  }
  /* ============================================================
     صفحه‌ی آرشیو — جست‌وجو، فیلتر، مرتب‌سازی، مودال
     ============================================================ */
  var archGrid = document.getElementById("archive-grid");
  if (archGrid) {
    var state = { q: "", style: new URLSearchParams(location.search).get("style") || "همه", sort: "old", nationality: new URLSearchParams(location.search).get("nationality") || "" };

    /* نرمال‌سازی متنِ جست‌وجو: ی/ك عربی، نیم‌فاصله، حروفِ کوچک */
    function norm(s) {
      return String(s).toLowerCase()
        .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
        .replace(/ۀ|ة/g, "ه").replace(/\u200c/g, " ")
        .replace(/\s+/g, " ").trim();
    }

    function visibleList() {
      var list = ART.slice();
      if (state.style !== "همه") {
        list = list.filter(function (a) { return a.styles_fa.indexOf(state.style) !== -1; });
      }
      if (state.nationality) {
        list = list.filter(function (a) { return a.nationality_fa === state.nationality; });
      }
      if (state.q) {
        var q = norm(state.q);
        list = list.filter(function (a) {
          return norm(a.fa + " " + a.en + " " + a.artist_fa + " " + a.artist_en + " " + a.year_fa + " " + a.en_year + " " + a.medium_fa + " " + (a.nationality_fa || "") + " " + a.styles_fa.join(" ")).indexOf(q) !== -1;
        });
      }
      if (state.sort === "old") list.sort(function (a, b) { return yearValue(a) - yearValue(b); });
      else if (state.sort === "new") list.sort(function (a, b) { return yearValue(b) - yearValue(a); });
      else if (state.sort === "artist") list.sort(function (a, b) { return a.artist_fa.localeCompare(b.artist_fa, "fa"); });
      else if (state.sort === "title") list.sort(function (a, b) { return a.fa.localeCompare(b.fa, "fa"); });
      return list;
    }

    function renderCount(n) {
      var c = document.getElementById("arch-count");
      if (c) c.textContent = n.toLocaleString("fa-IR") + " تابلو";
    }

    function renderArchive() {
      var list = visibleList();
      renderCount(list.length);
      archGrid.innerHTML = "";
      list.forEach(function (a) {
        var i = ART.indexOf(a);
        var link = el("a", "arch-card" + (a.key === todayKey ? " is-today" : ""));
        link.href = artworkLink(a);
        link.dataset.key = a.key;
        var body = el("div", "arch-body");
        body.innerHTML =
          '<span class="arch-fa">' + esc(a.fa) + "</span>" +
          '<span class="arch-en">' + esc(a.en) + "</span>" +
          '<span class="arch-meta"><b>' + esc(artistName(a)) + '</b><span class="arch-details"><span class="arch-year">' + esc(a.year_fa) + '</span></span></span>' +
          '<span class="arch-medium">' + esc(a.medium_fa) + "</span>" +
          '<span class="arch-styles">' + nationalityTag(a, false) + styleTags(a, false) + '</span>';
        var top = el("div", "arch-top");
        var img = document.createElement("img");
        img.src = a.thumb_file || "thumbs/" + a.key + ".webp";
        img.alt = a.fa;
        img.loading = "lazy";
        img.decoding = "async";
        top.appendChild(img);
        top.appendChild(el("span", "arch-no", "№ " + (i + 1)));
        if (a.key === todayKey) top.appendChild(el("span", "arch-today", "امروز"));
        link.appendChild(top);
        link.appendChild(body);
        archGrid.appendChild(link);
      });
      if (!list.length) {
        archGrid.appendChild(el("p", "empty-note", "چیزی پیدا نشد — عبارتِ دیگری را امتحان کنید یا فیلتر را بردارید."));
      }
    }

    var nationalitySelect = document.getElementById("arch-nationality");
    var row = document.getElementById("filter-row");
    function refreshArchiveFilters() {
      var nationalityCounts = {}, styles = {};
      ART.forEach(function(a) {
        if(a.nationality_fa)nationalityCounts[a.nationality_fa]=(nationalityCounts[a.nationality_fa]||0)+1;
        a.styles_fa.forEach(function(style) { styles[style]=1; });
      });
      if(nationalitySelect) {
        nationalitySelect.replaceChildren();
        var all = el('option',null,'همهٔ ملیت‌ها');all.value='';nationalitySelect.appendChild(all);
        if(state.nationality&&!nationalityCounts[state.nationality])nationalityCounts[state.nationality]=0;
        Object.keys(nationalityCounts).sort(function(a,b){return a.localeCompare(b,'fa');}).forEach(function(nationality){
          var option=el('option');option.value=nationality;option.textContent=nationality+' ('+nationalityCounts[nationality].toLocaleString('fa-IR')+')';nationalitySelect.appendChild(option);
        });
        nationalitySelect.value=state.nationality;
      }
      if(state.style!=='همه')styles[state.style]=1;
      if(row) {
        row.replaceChildren();
        ['همه'].concat(Object.keys(styles).sort(function(a,b){return a.localeCompare(b,'fa');})).forEach(function(c){
          var b=el('button','filter-btn',c);b.type='button';b.classList.toggle('is-on',c===state.style);b.setAttribute('aria-pressed',String(c===state.style));
          b.addEventListener('click',function(){
            state.style=c;var url=new URL(location.href);if(c==='همه')url.searchParams.delete('style');else url.searchParams.set('style',c);
            history.replaceState(null,'',url.pathname+url.search+url.hash);refreshArchiveFilters();renderArchive();
          });row.appendChild(b);
        });
      }
    }
    if(nationalitySelect)nationalitySelect.addEventListener('change',function(){
      state.nationality=nationalitySelect.value;var url=new URL(location.href);
      if(state.nationality)url.searchParams.set('nationality',state.nationality);else url.searchParams.delete('nationality');
      history.replaceState(null,'',url.pathname+url.search+url.hash);renderArchive();
    });
    refreshArchiveFilters();
    refreshArchiveCatalog=function(){
      refreshArchiveFilters();renderArchive();
      if(!document.querySelector('.modal-back')&&location.hash.indexOf('#art-')===0){
        var deep=ART.find(function(a){return a.key===location.hash.slice(5);});if(deep)openModal(deep);
      }
    };

    /* جست‌وجو */
    var search = document.getElementById("arch-search");
    if (search) {
      var t = null;
      search.addEventListener("input", function () {
        clearTimeout(t);
        t = setTimeout(function () { state.q = search.value; renderArchive(); }, 160);
      });
    }

    /* مرتب‌سازی */
    var sortSel = document.getElementById("arch-sort");
    if (sortSel) {
      sortSel.addEventListener("change", function () { state.sort = sortSel.value; renderArchive(); });
    }

    renderArchive();

    /* ---------- مودالِ جزئیات ---------- */
    var modalKeyHandler = null;
    var modalOpener = null;
    function closeModal() {
      if (modalKeyHandler) document.removeEventListener("keydown", modalKeyHandler);
      modalKeyHandler = null;
      var back = document.querySelector(".modal-back");
      if (back) back.remove();
      document.body.style.overflow = "";
      history.replaceState(null, "", location.pathname + location.search);
      if (modalOpener && modalOpener.isConnected) modalOpener.focus();
    }
    function openModal(a) {
      closeModal();
      modalOpener = document.activeElement;
      document.body.style.overflow = "hidden";

      var back = el("div", "modal-back");
      var m = el("div", "modal");
      m.setAttribute("role", "dialog");
      m.setAttribute("aria-modal", "true");
      m.setAttribute("aria-label", a.fa);

      var close = el("button", "modal-close", window.pwIcon("x"));
      close.type = "button";
      close.setAttribute("aria-label", "بستن");
      close.addEventListener("click", closeModal);

      var fig = el("div", "m-figwrap");
      var frame = el("div", "art-frame small");
      var mat = el("div", "mat");
      var img = document.createElement("img");
      artworkImage(img, a.key);
      img.alt = a.fa;
      mat.appendChild(img);
      frame.appendChild(mat);
      fig.appendChild(frame);

      var body = el("div", "m-body");

      body.appendChild(el("h3", "title-fa", esc(a.fa)));
      body.appendChild(el("p", "title-en", esc([a.en, a.artist_en].filter(Boolean).join(" · "))));
      if (a.key === todayKey) body.appendChild(el("div", "art-context", '<span class="badge-day">نقاشیِ امروز</span>'));
      body.appendChild(factsDl(a));
      body.appendChild(chipsRow(a));
      body.appendChild(el("p", "desc", esc(a.desc_fa)));
    body.appendChild(el("p", "credit-note", artworkCredit(a)));
      body.appendChild(whisperBox(a));
      body.appendChild(paletteRow(a));
      body.appendChild(artworkActions(a));


      body.appendChild(styleReferences(a));
      m.appendChild(close);
      m.appendChild(fig);
      m.appendChild(body);
      back.appendChild(m);
      document.body.appendChild(back);

      back.addEventListener("click", function (e) { if (e.target === back) closeModal(); });
      close.focus();
      modalKeyHandler = function (e) {
        if (e.key === "Escape") closeModal();
        if (e.key === "Tab") {
          var focusable = Array.from(m.querySelectorAll('button:not([disabled]),a[href],input,select,summary,[tabindex="0"]')).filter(function(node) { var closed = node.closest("details:not([open])"); return node.getClientRects().length > 0 && (!closed || node === closed.querySelector("summary")); });
          var first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      document.addEventListener("keydown", modalKeyHandler);

      history.replaceState(null, "", "#art-" + a.key);
    }

    /* کلیک روی کارت‌ها → مودال */
    archGrid.addEventListener("click", function (e) {
      var card = e.target.closest(".arch-card");
      if (!card) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      var a = ART.filter(function (x) { return x.key === card.dataset.key; })[0];
      if (a) openModal(a);
    });

    /* ورود با لینکِ عمیق: archive.html?v=cinema-20261228-1#art-KEY */
    if (location.hash.indexOf("#art-") === 0) {
      var key = location.hash.replace("#art-", "");
      var deep = ART.filter(function (x) { return x.key === key; })[0];
      if (deep) openModal(deep);
    }
  }

  /* ---------- صفحه‌ی درباره: شمارنده ---------- */
  function updateStats() {
  var stat1 = document.getElementById("stat-count");
  if (stat1) stat1.textContent = ART.length.toLocaleString("fa-IR");
  var stat2 = document.getElementById("stat-artists");
  if (stat2) {
    var artists = {};
    ART.forEach(function (a) { artists[(a.artist_en || artistName(a)).normalize("NFD").replace(/[\u0300-\u036f]/g, "")] = 1; });
    stat2.textContent = Object.keys(artists).length.toLocaleString("fa-IR");
  }
  var stat3 = document.getElementById("stat-years");
  if (stat3) {
    var ys = ART.map(function (a) { return yearValue(a); }).filter(Boolean);
    stat3.textContent = Math.min.apply(null, ys).toLocaleString("fa-IR", { useGrouping: false });
  }
  }
  updateStats();
  if(!channelPage)Promise.resolve(window.PW_CATALOG_READY||[]).then(function(imported){
    var seen=new Set(ART.map(function(a){return a.key;}));
    imported.forEach(function(a){if(!seen.has(a.key)){ART.push(a);seen.add(a.key);}});
    if(imported.length){if(refreshArchiveCatalog)refreshArchiveCatalog();renderShelf(art);updateStats();}
    if(window.PW_CATALOG_ERROR&&archGrid){var feedNote=el('p','empty-note','تابلوهای تازه موقتاً بارگذاری نشدند؛ آرشیو اصلی در دسترس است.');feedNote.setAttribute('role','status');archGrid.before(feedNote);}
  });
})();
