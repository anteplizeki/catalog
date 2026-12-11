#!/usr/bin/env python3
"""Katalog sitesini üretir: catalogs/<klasör>/ -> _site/

Her katalog klasöründe sayfalar iki yoldan gelebilir:
  1. pages/ klasöründe JPG/PNG görseller (dosya adı sırasıyla: 001.jpg, 002.jpg ...)
  2. ya da tek bir PDF (sayfalar PDF'ten görsele çevrilir)
İkisi birden varsa sayfalar görsellerden alınır, PDF yalnızca indirme içindir.

Neden iki yol: Büyük kataloglar (yüzlerce MB) GitHub'ın 100 MB dosya sınırına
takılıyor; bu yüzden sayfa görselleri yönetim panelinde küçültülüp yükleniyor.
Web boyutları (WebP) her yayında burada yeniden üretiliyor, depoya
commit'lenmiyor.

Gerekenler: Pillow; PDF'li kataloglar için pdftoppm/pdfinfo (poppler-utils)
ve cwebp (webp). cwebp yoksa ImageMagick 'convert' ile devam eder.

Kullanım:  python3 scripts/build.py [--out _site]
"""
import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOGS = ROOT / "catalogs"
SITE_SRC = ROOT / "site"

# Görsel genişlikleri. Büyük boy tam ekran/yakınlaştırma için, orta boy
# telefon ve tablet için; küçük boy önizleme şeridi ve ana sayfa kartları için.
# Telefonda 33 MB'lık PDF yerine ~150 KB'lık görseller inmesi asıl kazanç.
SIZES = {"l": 2400, "m": 1200, "s": 400}
WEBP_Q = {"l": 82, "m": 80, "s": 75}


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)


def slugify(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "catalog"


def pdf_info(pdf):
    out = subprocess.run(["pdfinfo", str(pdf)], check=True, capture_output=True, text=True).stdout
    pages = int(re.search(r"^Pages:\s+(\d+)", out, re.M).group(1))
    m = re.search(r"^Page size:\s+([\d.]+) x ([\d.]+)", out, re.M)
    w, h = (float(m.group(1)), float(m.group(2))) if m else (1, 1.414)
    return pages, w, h


def encode(png, dst, width, quality):
    if shutil.which("cwebp"):
        run(["cwebp", "-quiet", "-q", str(quality), "-resize", str(width), "0", str(png), "-o", str(dst)])
    else:
        run(["convert", str(png), "-resize", f"{width}x", "-quality", str(quality), str(dst)])


def render_pages(pdf, out_dir, page_w):
    """PDF'in her sayfasını üç boyutta WebP'ye çevirir."""
    out_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        # En büyük hedef genişliğe göre çözünürlük seç; gereğinden büyük
        # render etmek yalnızca süreyi uzatır.
        dpi = max(72, round(SIZES["l"] / (page_w / 72)))
        run(["pdftoppm", "-r", str(dpi), "-png", str(pdf), f"{tmp}/p"])
        pngs = sorted(Path(tmp).glob("p-*.png"))
        for i, png in enumerate(pngs, 1):
            for key, width in SIZES.items():
                encode(png, out_dir / f"{i:03d}-{key}.webp", width, WEBP_Q[key])
    return len(pngs)


IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}


def natural_key(p):
    # "2.jpg" "10.jpg"den önce gelsin; sayfa sırası dosya adındaki sayılardan.
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", p.name)]


def render_images(images, out_dir):
    """Hazır sayfa görsellerini üç boyutta WebP'ye çevirir; ilk sayfanın oranını döner."""
    from PIL import Image, ImageOps

    out_dir.mkdir(parents=True, exist_ok=True)
    ratio = None
    for i, src in enumerate(images, 1):
        with Image.open(src) as im:
            # Telefon/kamera fotoğraflarında yön bilgisi EXIF'te durur;
            # uygulanmazsa sayfa yan dönük görünür.
            im = ImageOps.exif_transpose(im).convert("RGB")
            if ratio is None:
                ratio = im.width / im.height
            for key, width in SIZES.items():
                w = min(width, im.width)
                h = round(im.height * w / im.width)
                im.resize((w, h), Image.LANCZOS).save(
                    out_dir / f"{i:03d}-{key}.webp", "WEBP", quality=WEBP_Q[key], method=4
                )
    return len(images), ratio


def load_meta(folder):
    f = folder / "catalog.json"
    meta = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    meta.setdefault("title", folder.name.replace("-", " ").replace("_", " ").title())
    meta.setdefault("subtitle", "")
    meta.setdefault("order", 999)
    meta.setdefault("listed", True)
    meta.setdefault("pdfUrl", "")
    return meta


def fill(template, values):
    for k, v in values.items():
        template = template.replace("{{" + k + "}}", v)
    return template


def build(out):
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(SITE_SRC / "assets", out / "assets")
    shutil.copytree(SITE_SRC / "admin", out / "admin")
    viewer_tpl = (SITE_SRC / "viewer.html").read_text(encoding="utf-8")
    index_tpl = (SITE_SRC / "index.html").read_text(encoding="utf-8")

    catalogs = []
    folders = sorted(p for p in CATALOGS.iterdir() if p.is_dir()) if CATALOGS.is_dir() else []
    for folder in folders:
        pdfs = sorted(folder.glob("*.pdf"))
        pages_dir = folder / "pages"
        images = sorted(
            (p for p in pages_dir.iterdir() if p.suffix.lower() in IMG_EXT), key=natural_key
        ) if pages_dir.is_dir() else []
        if not images and not pdfs:
            continue
        pdf = pdfs[0] if pdfs else None
        meta = load_meta(folder)
        slug = slugify(folder.name)
        dest = out / slug
        if images:
            print(f"• {folder.name} -> /{slug}/  ({len(images)} images)", flush=True)
            count, ratio = render_images(images, dest / "pages")
        else:
            print(f"• {folder.name} -> /{slug}/  ({pdf.name})", flush=True)
            _, pw, ph = pdf_info(pdf)
            count = render_pages(pdf, dest / "pages", pw)
            ratio = pw / ph

        # İndirme: depodaki PDF, yoksa catalog.json'daki dış link (büyük PDF'ler
        # için Drive vb.), o da yoksa indirme butonu gizlenir.
        pdf_href, pdf_size = "", ""
        if pdf:
            shutil.copy2(pdf, dest / pdf.name)
            size_mb = pdf.stat().st_size / 1_000_000
            pdf_href = pdf.name
            pdf_size = f"{size_mb:.0f} MB" if size_mb >= 1 else f"{size_mb * 1000:.0f} KB"
        elif meta["pdfUrl"]:
            pdf_href = meta["pdfUrl"]

        data = {
            "title": meta["title"],
            "subtitle": meta["subtitle"],
            "pages": count,
            "ratio": round(ratio, 4),
            "pdf": pdf_href,
            "pdfSize": pdf_size,
            # Her yayında değişir; yönetim paneli yeni sürümün yayına çıktığını buradan anlıyor.
            "build": os.environ.get("GITHUB_SHA", "")[:7] or str(int(time.time())),
        }
        (dest / "index.html").write_text(
            fill(viewer_tpl, {
                "TITLE": html.escape(meta["title"]),
                "SUBTITLE": html.escape(meta["subtitle"]),
                "DATA": json.dumps(data, ensure_ascii=False).replace("</", "<\\/"),
            }),
            encoding="utf-8",
        )
        if meta["listed"]:
            catalogs.append((meta["order"], meta["title"], slug, meta, count))

    catalogs.sort()
    cards = []
    for _, title, slug, meta, count in catalogs:
        cards.append(
            f'<a class="card" href="{slug}/">'
            f'<div class="card-img"><img src="{slug}/pages/001-m.webp" alt="" loading="lazy"></div>'
            f'<div class="card-body"><h2>{html.escape(title)}</h2>'
            f'<p>{html.escape(meta["subtitle"])}</p>'
            f'<span class="card-meta">{count} pages</span></div></a>'
        )
    empty = '<p class="empty">No catalogs yet.</p>'
    (out / "index.html").write_text(
        fill(index_tpl, {"CARDS": "\n".join(cards) or empty}), encoding="utf-8"
    )
    # GitHub Pages'in Jekyll işlemesini kapatır; aksi halde _ ile başlayan
    # dosyalar yayınlanmaz ve derleme gereksiz yavaşlar.
    (out / ".nojekyll").write_text("")
    print(f"Done: {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "_site"))
    args = ap.parse_args()
    try:
        build(Path(args.out))
    except subprocess.CalledProcessError as e:
        sys.exit(f"Komut başarısız: {e.cmd}")
