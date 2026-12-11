# Catalog

Müşterilere link olarak gönderilen katalog sitesi. Yayın adresi:
**https://anteplizeki.github.io/catalog/**

Her katalogun kendi linki vardır, ör. `https://anteplizeki.github.io/catalog/history/`.
Belirli bir sayfaya link vermek için sonuna `#5` gibi sayfa numarası eklenir.

## Yeni katalog ekleme: Yönetim paneli (önerilen)

Adres: **https://anteplizeki.github.io/catalog/admin/**

1. Katalog adını (İngilizce) yazın, sayfa JPG'lerini seçin, **Yayınla** deyin.
2. Görseller tarayıcıda web boyutuna (2400 px) küçültülüp yüklenir. Bu yüzden
   baskı kalitesindeki büyük dosyalar sorun olmaz.
3. 2-3 dakika sonra panel "Yayında!" der ve müşteriye gidecek linki gösterir.

Sayfa sırası dosya adına göre belirlenir (01.jpg, 02.jpg … ya da sayfa 1, sayfa 2 …).
Panelden katalog düzenlenebilir (başlık, sayfaları değiştirme, listede gizleme)
ve silinebilir.

PDF indirme isteğe bağlıdır: 50 MB'a kadar PDF doğrudan yüklenebilir. Daha
büyük PDF'ler (ör. 800 MB) GitHub'a sığmaz; Google Drive gibi bir yere koyup
linkini panelde "PDF linki" alanına yazın. İkisi de boşsa indirme butonu görünmez.

### Panele giriş anahtarı (bir kez yapılır)

Panel, yalnızca bu depoya yazabilen kişisel bir GitHub anahtarıyla çalışır.

1. https://github.com/settings/personal-access-tokens/new adresini açın.
2. **Token name**: `katalog-paneli`, **Expiration**: 1 yıl (Custom).
3. **Repository access** → **Only select repositories** → `anteplizeki/catalog`.
4. **Permissions → Repository permissions → Contents** → **Read and write**.
5. **Generate token** deyin, çıkan `github_pat_…` ile başlayan anahtarı kopyalayıp
   panele yapıştırın.

Anahtar yalnızca kullandığınız tarayıcıda saklanır. Şifre gibi davranın:
kimseyle paylaşmayın. Ele geçtiğini düşünürseniz aynı sayfadan silip yenisini
oluşturun.

## Elle ekleme (panel olmadan)

`catalogs/<link-adı>/pages/` klasörüne JPG'leri ya da `catalogs/<link-adı>/`
klasörüne tek bir PDF'i GitHub'da **Add file → Upload files** ile yükleyin.
GitHub'ın web yüklemesi dosya başına 25 MB ile sınırlıdır.

İsteğe bağlı `catalog.json`:

```json
{
  "title": "Modern",
  "subtitle": "Rug Collection",
  "order": 2,
  "listed": true,
  "pdfUrl": ""
}
```

- `order`: ana sayfadaki sıra (küçük olan önce).
- `listed: false`: katalog ana sayfada listelenmez, yalnızca linkini bilen açar.
  (Bu bir şifre değildir; linki alan herkes açabilir.)
- `pdfUrl`: büyük PDF'ler için dış indirme linki.

## Yapı

- `catalogs/<klasör>/` – `pages/` içinde JPG'ler ya da tek PDF, isteğe bağlı `catalog.json`
- `site/admin/` – yönetim paneli
- `site/` – sayfa şablonları, stil ve görüntüleyici kodu
- `scripts/build.py` – PDF sayfalarını WebP görsellere çevirip `_site/` üretir
- `.github/workflows/pages.yml` – main'e her gönderimde siteyi üretip yayınlar

Yerelde denemek için (Pillow, poppler-utils ve webp kurulu olmalı):

```
python3 scripts/build.py
python3 -m http.server -d _site 8000
```
