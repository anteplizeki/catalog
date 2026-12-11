// Katalog yönetim paneli.
//
// Neden sunucusuz: Site GitHub Pages'te statik duruyor; ayrı bir sunucu
// (ve onun bakımı, ücreti, güvenliği) olmasın diye panel doğrudan GitHub
// API'sine yazıyor. Yetki, kullanıcının yalnızca bu depoya "Contents" yazma
// izni olan kişisel erişim anahtarıyla (fine-grained token) sağlanıyor.
// Anahtar yalnızca tarayıcıda (localStorage/sessionStorage) tutulur.
//
// Neden görseller tarayıcıda küçültülüyor: Baskı kalitesindeki sayfalar
// 10-30 MB olabiliyor; GitHub'ın dosya ve depo sınırlarına takılmamak ve
// yüklemeyi hızlandırmak için 2400 px genişliğe indirip öyle gönderiyoruz.
// Ekran için bu çözünürlük fazlasıyla yeterli.
(function () {
  "use strict";

  var API = window.CATALOG_API || "https://api.github.com";
  var BRANCH = "main";
  var MAX_W = 2400;
  var JPEG_Q = 0.88;
  var PDF_MAX = 50 * 1024 * 1024;
  var CONCURRENCY = 3;

  // Depo adı adresten çıkarılıyor (owner.github.io/repo/admin/); böylece
  // depo başka hesaba taşınsa bile kod değişmeden çalışır.
  var OWNER = "anteplizeki", REPO = "catalog";
  var hm = location.hostname.match(/^([^.]+)\.github\.io$/);
  if (hm) { OWNER = hm[1]; REPO = location.pathname.split("/")[1] || REPO; }
  var REPO_PATH = "/repos/" + OWNER + "/" + REPO;
  var SITE_ROOT = new URL("../", location.href).href;

  var $ = function (id) { return document.getElementById(id); };
  var token = localStorage.getItem("catalogToken") || sessionStorage.getItem("catalogToken") || "";
  var editing = null; // düzenlenen katalogun klasör adı; yeni katalogda null
  var files = [];

  // ---------- GitHub API ----------
  function gh(method, path, body) {
    return fetch(API + path, {
      method: method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    }).then(function (r) {
      if (r.status === 404 && method === "GET") return null;
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var e = new Error(j.message || ("HTTP " + r.status));
          e.status = r.status;
          throw e;
        }
        return j;
      });
    });
  }

  function b64utf8(s) { return btoa(unescape(encodeURIComponent(s))); }
  function utf8b64(s) { return decodeURIComponent(escape(atob(s.replace(/\s/g, "")))); }

  function blobToB64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(",")[1]); };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }

  function friendlyError(e) {
    if (e.status === 401) return "Erişim anahtarı geçersiz ya da süresi dolmuş. Çıkış yapıp yeni anahtarla girin.";
    if (e.status === 403) return "Bu anahtarın depoya yazma izni yok. Anahtarda 'Contents: Read and write' izni olmalı.";
    if (e.status === 409 || e.status === 422) return "Aynı anda başka bir değişiklik yapıldı. Lütfen tekrar deneyin.";
    return "Hata: " + e.message;
  }

  // ---------- Giriş ----------
  function showLoggedIn(on) {
    $("login").hidden = on;
    $("list-panel").hidden = !on;
    $("logout").hidden = !on;
    if (!on) $("form-panel").hidden = true;
  }

  function login() {
    var msg = $("login-msg");
    msg.className = "msg"; msg.textContent = "Kontrol ediliyor…";
    return gh("GET", REPO_PATH).then(function (repo) {
      if (!repo) throw Object.assign(new Error("Depo bulunamadı"), { status: 403 });
      if (repo.permissions && repo.permissions.push === false) throw Object.assign(new Error("no push"), { status: 403 });
      msg.textContent = "";
      showLoggedIn(true);
      loadList();
    }).catch(function (e) {
      msg.className = "msg err"; msg.textContent = friendlyError(e);
      showLoggedIn(false);
    });
  }

  $("login-btn").onclick = function () {
    token = $("token").value.trim();
    if (!token) return;
    localStorage.removeItem("catalogToken"); sessionStorage.removeItem("catalogToken");
    ($("remember").checked ? localStorage : sessionStorage).setItem("catalogToken", token);
    login();
  };
  $("logout").onclick = function () {
    localStorage.removeItem("catalogToken"); sessionStorage.removeItem("catalogToken");
    token = ""; $("token").value = "";
    showLoggedIn(false);
  };

  // ---------- Liste ----------
  var catalogs = {};

  function loadList() {
    var list = $("list");
    list.innerHTML = '<p class="hint">Yükleniyor…</p>';
    gh("GET", REPO_PATH + "/contents/catalogs?ref=" + BRANCH).then(function (items) {
      var dirs = (items || []).filter(function (i) { return i.type === "dir"; });
      return Promise.all(dirs.map(function (d) {
        return gh("GET", REPO_PATH + "/contents/catalogs/" + encodeURIComponent(d.name) + "/catalog.json?ref=" + BRANCH)
          .then(function (f) {
            var meta = {};
            try { if (f) meta = JSON.parse(utf8b64(f.content)); } catch (e) { /* bozuk json: varsayılanlar */ }
            return { slug: d.name, meta: meta };
          });
      }));
    }).then(function (rows) {
      catalogs = {};
      list.innerHTML = "";
      if (!rows.length) { list.innerHTML = '<p class="hint">Henüz katalog yok.</p>'; return; }
      rows.sort(function (a, b) { return (a.meta.order || 999) - (b.meta.order || 999) || a.slug.localeCompare(b.slug); });
      rows.forEach(function (r) {
        catalogs[r.slug] = r.meta;
        var url = SITE_ROOT + r.slug + "/";
        var el = document.createElement("div");
        el.className = "item";
        el.innerHTML =
          '<div class="info"><strong></strong><span></span></div>' +
          '<div class="acts">' +
          '<a class="btn ghost" target="_blank" rel="noopener">Aç</a>' +
          '<button class="btn ghost" data-act="copy">Linki kopyala</button>' +
          '<button class="btn ghost" data-act="edit">Düzenle</button>' +
          '<button class="btn ghost" data-act="del">Sil</button></div>';
        el.querySelector("strong").textContent = r.meta.title || r.slug;
        if (r.meta.listed === false) {
          var t = document.createElement("span"); t.className = "tag"; t.textContent = "listede gizli";
          el.querySelector("strong").appendChild(t);
        }
        el.querySelector(".info span").textContent = url;
        el.querySelector("a").href = url;
        el.querySelector('[data-act=copy]').onclick = function (ev) {
          navigator.clipboard.writeText(url).then(function () { ev.target.textContent = "Kopyalandı ✓"; });
        };
        el.querySelector('[data-act=edit]').onclick = function () { openForm(r.slug); };
        el.querySelector('[data-act=del]').onclick = function () { removeCatalog(r.slug, r.meta.title || r.slug); };
        list.appendChild(el);
      });
    }).catch(function (e) {
      list.innerHTML = ""; var p = document.createElement("p");
      p.className = "msg err"; p.textContent = friendlyError(e); list.appendChild(p);
    });
  }

  // ---------- Form ----------
  function slugify(s) {
    var map = { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" };
    return s.toLowerCase().replace(/[çğıöşüâîû]/g, function (c) { return map[c]; })
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  }

  $("slug-prefix").textContent = SITE_ROOT;
  var slugTouched = false;
  $("f-title").oninput = function () { if (!editing && !slugTouched) $("f-slug").value = slugify(this.value); };
  $("f-slug").oninput = function () { slugTouched = true; };

  function openForm(slug) {
    editing = slug || null;
    slugTouched = false;
    var m = slug ? catalogs[slug] : {};
    $("form-title").textContent = slug ? "Düzenle: " + (m.title || slug) : "Yeni katalog";
    $("f-title").value = m.title || "";
    $("f-subtitle").value = m.subtitle || "";
    $("f-slug").value = slug || "";
    $("f-slug").disabled = !!slug;
    $("f-listed").checked = m.listed !== false;
    $("f-pdfurl").value = m.pdfUrl || "";
    $("f-images").value = ""; $("f-pdf").value = "";
    files = []; renderThumbs();
    $("pages-hint").textContent = slug
      ? "Sayfaları değiştirmek istemiyorsanız boş bırakın. Yeni görsel seçerseniz eski sayfaların tamamı bunlarla değiştirilir."
      : "Görseller dosya adına göre sıralanır (01.jpg, 02.jpg …). Tarayıcıda web boyutuna küçültülüp yüklenir; büyük dosyalar sorun değildir.";
    $("form-msg").textContent = ""; $("progress").hidden = true;
    $("save-btn").disabled = false;
    $("form-panel").hidden = false;
    $("list-panel").hidden = true;
    window.scrollTo(0, 0);
  }
  $("new-btn").onclick = function () { openForm(null); };
  $("cancel-btn").onclick = function () { $("form-panel").hidden = true; $("list-panel").hidden = false; };

  function naturalCompare(a, b) {
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  }
  $("f-images").onchange = function () {
    files = Array.prototype.slice.call(this.files).filter(function (f) { return /^image\//.test(f.type); });
    files.sort(naturalCompare);
    renderThumbs();
  };
  function renderThumbs() {
    var box = $("f-thumbs");
    box.querySelectorAll("img").forEach(function (i) { URL.revokeObjectURL(i.src); });
    box.innerHTML = "";
    files.forEach(function (f, i) {
      var fig = document.createElement("figure");
      var img = document.createElement("img");
      img.loading = "lazy"; img.src = URL.createObjectURL(f);
      var cap = document.createElement("figcaption");
      cap.textContent = (i + 1) + " · " + f.name;
      fig.appendChild(img); fig.appendChild(cap); box.appendChild(fig);
    });
  }

  // Görseli en fazla MAX_W genişliğe küçültüp JPEG'e çevirir.
  function shrink(file) {
    var load = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: "from-image" })
      : new Promise(function (res, rej) {
          var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = URL.createObjectURL(file);
        });
    return load.then(function (img) {
      var w = Math.min(MAX_W, img.width), h = Math.round(img.height * w / img.width);
      var c = document.createElement("canvas");
      c.width = w; c.height = h;
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); // saydam PNG'ler siyah çıkmasın
      ctx.drawImage(img, 0, 0, w, h);
      if (img.close) img.close();
      return new Promise(function (res) { c.toBlob(res, "image/jpeg", JPEG_Q); });
    });
  }

  function setProgress(done, total, text) {
    $("progress").hidden = false;
    $("progress-fill").style.width = Math.round(100 * done / Math.max(1, total)) + "%";
    msg(text);
  }
  function msg(text, cls) { var m = $("form-msg"); m.className = "msg" + (cls ? " " + cls : ""); m.textContent = text; }

  // Sınırlı eşzamanlılıkla sırayla çalıştır: hem hızlı hem de GitHub'ın
  // kötüye kullanım sınırına takılmayacak kadar yavaş.
  function pool(items, worker, onDone) {
    var i = 0, done = 0, results = new Array(items.length);
    return new Promise(function (res, rej) {
      if (!items.length) return res(results);
      function next() {
        if (i >= items.length) return;
        var k = i++;
        worker(items[k], k).then(function (r) {
          results[k] = r; done++; onDone(done);
          if (done === items.length) res(results); else next();
        }, rej);
      }
      for (var n = 0; n < Math.min(CONCURRENCY, items.length); n++) next();
    });
  }

  function listFiles(dir) {
    return gh("GET", REPO_PATH + "/contents/" + dir + "?ref=" + BRANCH).then(function (items) {
      return (items || []).filter(function (i) { return i.type === "file"; }).map(function (i) { return i.path; });
    });
  }

  // Tüm değişiklikleri tek commit'te gönderir: site tek seferde güncellensin,
  // yarım kalmış bir katalog yayına çıkmasın.
  function commit(entries, message) {
    return gh("GET", REPO_PATH + "/git/ref/heads/" + BRANCH).then(function (ref) {
      var parent = ref.object.sha;
      return gh("GET", REPO_PATH + "/git/commits/" + parent).then(function (c) {
        return gh("POST", REPO_PATH + "/git/trees", { base_tree: c.tree.sha, tree: entries });
      }).then(function (tree) {
        return gh("POST", REPO_PATH + "/git/commits", { message: message, tree: tree.sha, parents: [parent] });
      }).then(function (nc) {
        return gh("PATCH", REPO_PATH + "/git/refs/heads/" + BRANCH, { sha: nc.sha });
      });
    });
  }

  $("save-btn").onclick = function () {
    var title = $("f-title").value.trim();
    var slug = editing || slugify($("f-slug").value);
    var pdfFile = $("f-pdf").files[0];
    var pdfUrl = $("f-pdfurl").value.trim();

    if (!title) return msg("Katalog adını yazın.", "err");
    if (!slug) return msg("Link adını yazın.", "err");
    if (!editing && catalogs[slug]) return msg("Bu link adıyla bir katalog zaten var. Başka bir ad yazın ya da listeden 'Düzenle'yi kullanın.", "err");
    if (!editing && !files.length) return msg("Sayfa görsellerini seçin.", "err");
    if (pdfFile && pdfFile.size > PDF_MAX) return msg("PDF 50 MB'tan büyük. GitHub'a sığmaz; Google Drive gibi bir yere yükleyip linkini yazın.", "err");
    if (pdfUrl && !/^https:\/\//i.test(pdfUrl)) return msg("PDF linki https:// ile başlamalı.", "err");

    var old = editing ? catalogs[editing] : {};
    var meta = {
      title: title,
      subtitle: $("f-subtitle").value.trim(),
      order: old.order || Object.keys(catalogs).length + 1,
      listed: $("f-listed").checked,
      pdfUrl: pdfUrl
    };
    var base = "catalogs/" + slug + "/";
    var entries = [];
    var total = files.length + (pdfFile ? 1 : 0);
    $("save-btn").disabled = true;

    var oldPages = editing && files.length ? listFiles(base + "pages") : Promise.resolve([]);
    var oldPdfs = editing && (pdfFile || pdfUrl) ? listFiles(base.slice(0, -1)) : Promise.resolve([]);

    Promise.all([oldPages, oldPdfs]).then(function (old) {
      // Eski sayfaları ve (yeni PDF/link verildiyse) eski PDF'i sil.
      old[0].forEach(function (p) { entries.push({ path: p, mode: "100644", type: "blob", sha: null }); });
      old[1].filter(function (p) { return /\.pdf$/i.test(p); })
        .forEach(function (p) { entries.push({ path: p, mode: "100644", type: "blob", sha: null }); });

      setProgress(0, total, "Hazırlanıyor…");
      return pool(files, function (f, i) {
        return shrink(f).then(blobToB64).then(function (b64) {
          return gh("POST", REPO_PATH + "/git/blobs", { content: b64, encoding: "base64" });
        }).then(function (blob) {
          var name = String(i + 1).padStart(3, "0") + ".jpg";
          return { path: base + "pages/" + name, mode: "100644", type: "blob", sha: blob.sha };
        });
      }, function (done) { setProgress(done, total, "Sayfalar yükleniyor: " + done + " / " + files.length); });
    }).then(function (pageEntries) {
      entries = entries.filter(function (e) {
        return !pageEntries.some(function (p) { return p && p.path === e.path; });
      }).concat(pageEntries.filter(Boolean));
      if (!pdfFile) return;
      msg("PDF yükleniyor…");
      return blobToB64(pdfFile).then(function (b64) {
        return gh("POST", REPO_PATH + "/git/blobs", { content: b64, encoding: "base64" });
      }).then(function (blob) {
        var name = pdfFile.name.replace(/[^\w.\-]+/g, "-");
        entries = entries.filter(function (e) { return e.path !== base + name; });
        entries.push({ path: base + name, mode: "100644", type: "blob", sha: blob.sha });
        meta.pdfUrl = "";
      });
    }).then(function () {
      entries.push({ path: base + "catalog.json", mode: "100644", type: "blob", content: JSON.stringify(meta, null, 2) + "\n" });
      setProgress(total, total, "Kaydediliyor…");
      return commit(entries, (editing ? "Katalog güncellendi: " : "Yeni katalog: ") + title);
    }).then(function () {
      catalogs[slug] = meta;
      waitForSite(slug);
    }).catch(function (e) {
      $("save-btn").disabled = false;
      msg(friendlyError(e), "err");
    });
  };

  // Yayının bitmesini bekle: katalog sayfası yeni haliyle gelene kadar yokla.
  function waitForSite(slug) {
    var url = SITE_ROOT + slug + "/";
    var started = Date.now();
    var m = $("form-msg");
    var before = null;
    function check() {
      fetch(url + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
        return r.ok ? r.text() : "";
      }).catch(function () { return ""; }).then(function (html) {
        var stamp = (html.match(/window\.CATALOG = (.*?);<\/script>/) || [])[1] || "";
        if (before === null) before = stamp;
        if (stamp && stamp !== before) return done();
        if (Date.now() - started > 8 * 60 * 1000) {
          m.className = "msg";
          m.innerHTML = "Yükleme tamam. Site hâlâ güncelleniyor; birkaç dakika sonra <a target=\"_blank\" rel=\"noopener\"></a> adresini kontrol edin.";
          m.querySelector("a").href = url; m.querySelector("a").textContent = url;
          return finish();
        }
        setTimeout(check, 10000);
      });
    }
    function done() {
      m.className = "msg ok";
      m.innerHTML = "Yayında! Müşteriye gönderilecek link:\n<a target=\"_blank\" rel=\"noopener\"></a>";
      m.querySelector("a").href = url; m.querySelector("a").textContent = url;
      finish();
    }
    function finish() {
      $("progress").hidden = true;
      var back = document.createElement("button");
      back.className = "btn ghost"; back.textContent = "← Katalog listesine dön";
      back.style.marginTop = "12px";
      back.onclick = function () { $("form-panel").hidden = true; $("list-panel").hidden = false; loadList(); };
      m.appendChild(document.createElement("br")); m.appendChild(back);
    }
    m.className = "msg";
    m.textContent = "Yüklendi. Site hazırlanıyor, genellikle 2-3 dakika sürer. Bu sayfayı kapatmayın…";
    check();
  }

  // ---------- Silme ----------
  function removeCatalog(slug, title) {
    if (!confirm("\"" + title + "\" katalogu siteden kaldırılsın mı?\n\nLinki gönderdiğiniz müşteriler artık açamaz. (Dosyalar GitHub geçmişinde kalır, gerekirse geri getirilebilir.)")) return;
    gh("GET", REPO_PATH + "/git/trees/" + BRANCH + "?recursive=1").then(function (t) {
      var entries = t.tree.filter(function (e) { return e.type === "blob" && e.path.indexOf("catalogs/" + slug + "/") === 0; })
        .map(function (e) { return { path: e.path, mode: e.mode, type: "blob", sha: null }; });
      if (!entries.length) throw new Error("Dosya bulunamadı");
      return commit(entries, "Katalog kaldırıldı: " + title);
    }).then(function () {
      delete catalogs[slug];
      loadList();
      alert("Kaldırıldı. Site 2-3 dakika içinde güncellenir.");
    }).catch(function (e) { alert(friendlyError(e)); });
  }

  // ---------- Başlat ----------
  if (token) { $("token").value = token; login(); }
})();
