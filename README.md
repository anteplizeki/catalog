# Catalog

Müşterilere link olarak gönderilen katalog sitesi. Yayın adresi:
**https://anteplizeki.github.io/catalog/**

Her katalogun kendi linki vardır, ör. `https://anteplizeki.github.io/catalog/history/`.
Belirli bir sayfaya link vermek için sonuna `#5` gibi sayfa numarası eklenir.

## Yeni katalog ekleme (yalnızca tarayıcıdan)

1. GitHub'da depoyu açın → **Add file → Upload files**.
2. PDF'i yeni bir klasöre yükleyin: dosya adının başına klasör adını yazın,
   ör. `catalogs/modern/Modern.pdf`. Klasör adı linkte görünür
   (`.../catalog/modern/`), bu yüzden kısa, İngilizce ve boşluksuz olsun.
3. **Commit changes** deyin. 2–3 dakika içinde site kendiliğinden güncellenir
   (ilerlemeyi **Actions** sekmesinden izleyebilirsiniz).

İsteğe bağlı olarak aynı klasöre `catalog.json` koyarak başlığı ayarlayabilirsiniz:

```json
{
  "title": "Modern",
  "subtitle": "Rug Collection",
  "order": 2,
  "listed": true
}
```

- `order`: ana sayfadaki sıra (küçük olan önce).
- `listed: false`: katalog ana sayfada listelenmez, yalnızca linkini bilen açar.
  Bir müşteriye özel kataloglar için kullanın. (Bu bir şifre değildir; linki
  alan herkes açabilir.)

## Katalogu güncelleme / kaldırma

- Güncellemek: aynı klasördeki PDF'i yenisiyle değiştirin (her klasörde tek PDF olmalı).
- Kaldırmak: klasörü silin.

## Yapı

- `catalogs/<klasör>/` – PDF ve isteğe bağlı `catalog.json`
- `site/` – sayfa şablonları, stil ve görüntüleyici kodu
- `scripts/build.py` – PDF sayfalarını WebP görsellere çevirip `_site/` üretir
- `.github/workflows/pages.yml` – main'e her gönderimde siteyi üretip yayınlar

Yerelde denemek için (poppler-utils ve webp kurulu olmalı):

```
python3 scripts/build.py
python3 -m http.server -d _site 8000
```
