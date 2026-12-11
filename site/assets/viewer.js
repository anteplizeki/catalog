// Katalog görüntüleyici. Bağımlılık kullanmadık: hazır flipbook kütüphaneleri
// iki sayfalık kitap düzeni varsayıyor, oysa bizim sayfalar yatay sunum
// sayfaları; tek sayfa çevirme hem daha büyük görünüyor hem de bakımı kolay.
(function () {
  "use strict";
  var C = window.CATALOG;
  var N = C.pages;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $("stage"), book = $("book"), slider = $("slider");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var current = 1, busy = false;

  function src(n, size) { return "pages/" + String(n).padStart(3, "0") + "-" + size + ".webp"; }

  // Ekrandaki gerçek piksel genişliğine göre boy seç: telefonda gereksiz
  // büyük görsel indirmeyelim, büyük ekranda bulanık görünmesin.
  function bestSize() {
    return book.clientWidth * (window.devicePixelRatio || 1) > 1300 ? "l" : "m";
  }

  function makePage(n) {
    var el = document.createElement("div");
    el.className = "page";
    var img = document.createElement("img");
    img.alt = "Page " + n;
    img.decoding = "async";
    img.src = src(n, bestSize());
    var shade = document.createElement("div");
    shade.className = "shade";
    el.appendChild(img);
    el.appendChild(shade);
    return el;
  }

  function preload(n) {
    if (n < 1 || n > N) return;
    var i = new Image();
    i.src = src(n, bestSize());
  }

  // Sayfayı ekrana sığdır; oran PDF'ten geliyor.
  function layout() {
    var cs = getComputedStyle(stage);
    var w = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var h = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var bw = Math.min(w, h * C.ratio);
    book.style.width = Math.floor(bw) + "px";
    book.style.height = Math.floor(bw / C.ratio) + "px";
  }

  function updateUI() {
    $("cur").textContent = current;
    slider.value = current;
    $("prev").disabled = current <= 1;
    $("next").disabled = current >= N;
    if (location.hash !== "#" + current) history.replaceState(null, "", "#" + current);
    preload(current + 1);
    preload(current - 1);
  }

  function show(n) {
    book.innerHTML = "";
    book.appendChild(makePage(n));
    current = n;
    updateUI();
  }

  function go(n) {
    n = Math.max(1, Math.min(N, n));
    if (n === current || busy) return;
    if (reduceMotion || Math.abs(n - current) > 1 || !book.animate) { show(n); return; }

    busy = true;
    var forward = n > current;
    var oldEl = book.firstChild;
    var newEl = makePage(n);
    // İleri: eski sayfa sol kenarından kalkıp döner, altında yenisi görünür.
    // Geri: önceki sayfa soldan dönerek eskinin üstüne kapanır.
    var top = forward ? oldEl : newEl;
    if (forward) book.insertBefore(newEl, oldEl); else book.appendChild(newEl);
    var frames = [
      { transform: "rotateY(0deg)" },
      { transform: "rotateY(-95deg)" }
    ];
    var shade = [{ opacity: 0 }, { opacity: 1 }];
    if (!forward) { frames.reverse(); shade.reverse(); }
    var opts = { duration: 620, easing: "cubic-bezier(.45,.05,.35,1)", fill: "forwards" };
    top.style.zIndex = 2;
    var anim = top.animate(frames, opts);
    top.querySelector(".shade").animate(shade, opts);
    current = n;
    updateUI();
    anim.onfinish = function () {
      book.innerHTML = "";
      newEl.style.zIndex = "";
      newEl.getAnimations && newEl.getAnimations().forEach(function (a) { a.cancel(); });
      newEl.querySelector(".shade").getAnimations && newEl.querySelector(".shade").getAnimations().forEach(function (a) { a.cancel(); });
      book.appendChild(newEl);
      busy = false;
    };
  }

  // ---- Kontroller ----
  $("prev").onclick = function () { go(current - 1); };
  $("next").onclick = function () { go(current + 1); };
  slider.max = N;
  $("total").textContent = N;
  slider.oninput = function () { show(+slider.value); };

  // İndirme butonu: PDF yoksa gizli; dış link ise (büyük PDF'ler Drive vb.
  // yerde duruyor) yeni sekmede açılır, çünkü 'download' başka sitede çalışmaz.
  var pdf = $("btn-pdf");
  if (!C.pdf) {
    pdf.hidden = true;
  } else if (/^https?:/i.test(C.pdf)) {
    pdf.href = C.pdf;
    pdf.removeAttribute("download");
    pdf.target = "_blank";
    pdf.rel = "noopener";
    pdf.title = "Download PDF";
  } else {
    pdf.href = encodeURI(C.pdf);
    pdf.title = "Download PDF (" + C.pdfSize + ")";
  }
  pdf.setAttribute("aria-label", pdf.title);

  document.addEventListener("keydown", function (e) {
    if (!$("zoom").hidden || !$("thumbs").hidden) {
      if (e.key === "Escape") closeAll();
      return;
    }
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(current + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(current - 1); }
    else if (e.key === "Home") go(1);
    else if (e.key === "End") go(N);
  });

  // Kaydırma (swipe) ve sayfaya dokunma: sağ yarı ileri, sol yarı geri.
  // Sunumda tablet elde tutulurken tek dokunuşla ilerlemek için.
  var sx = null, sy = 0, st = 0;
  stage.addEventListener("pointerdown", function (e) {
    if (e.target.closest(".nav")) return;
    sx = e.clientX; sy = e.clientY; st = Date.now();
  });
  stage.addEventListener("pointerup", function (e) {
    if (sx === null) return;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(current + (dx < 0 ? 1 : -1)); return; }
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - st < 400 && e.target.closest(".book")) {
      var r = book.getBoundingClientRect();
      go(current + (e.clientX > r.left + r.width / 2 ? 1 : -1));
    }
  });
  stage.addEventListener("pointercancel", function () { sx = null; });
  book.addEventListener("dblclick", function () { openZoom(); });

  // ---- Tam ekran ----
  var root = document.documentElement;
  var canFull = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!canFull) $("btn-full").hidden = true;
  $("btn-full").onclick = function () {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      canFull.call(root);
    }
  };

  // ---- Tüm sayfalar ----
  var grid = $("thumb-grid");
  grid.style.setProperty("--ratio", C.ratio);
  for (var i = 1; i <= N; i++) {
    (function (n) {
      var b = document.createElement("button");
      b.className = "thumb";
      b.innerHTML = '<img loading="lazy" alt="" src="' + src(n, "s") + '"><span>' + n + "</span>";
      b.onclick = function () { closeAll(); show(n); };
      grid.appendChild(b);
    })(i);
  }
  $("btn-thumbs").onclick = function () {
    $("thumbs").hidden = false;
    var items = grid.children;
    for (var j = 0; j < items.length; j++) items[j].classList.toggle("active", j + 1 === current);
    items[current - 1].scrollIntoView({ block: "center" });
  };

  // ---- Yakınlaştırma ----
  var zs = $("zoom-scroll");
  function openZoom() {
    var img = $("zoom-img");
    img.src = src(current, "l");
    img.alt = "Page " + current;
    $("zoom").hidden = false;
    var center = function () {
      zs.scrollLeft = (zs.scrollWidth - zs.clientWidth) / 2;
      zs.scrollTop = (zs.scrollHeight - zs.clientHeight) / 2;
    };
    if (img.complete) center(); else img.onload = center;
  }
  $("btn-zoom").onclick = openZoom;
  // Fareyle sürükleyerek gezinme (dokunmatikte tarayıcı zaten kaydırıyor).
  var drag = null;
  zs.addEventListener("mousedown", function (e) { drag = { x: e.clientX, y: e.clientY, l: zs.scrollLeft, t: zs.scrollTop }; e.preventDefault(); });
  window.addEventListener("mousemove", function (e) {
    if (!drag) return;
    zs.scrollLeft = drag.l - (e.clientX - drag.x);
    zs.scrollTop = drag.t - (e.clientY - drag.y);
  });
  window.addEventListener("mouseup", function () { drag = null; });

  function closeAll() { $("zoom").hidden = true; $("thumbs").hidden = true; }
  document.querySelectorAll("[data-close]").forEach(function (b) { b.onclick = closeAll; });

  // ---- Başlat ----
  window.addEventListener("resize", layout);
  layout();
  var start = parseInt(location.hash.slice(1), 10);
  show(start >= 1 && start <= N ? start : 1);
})();
