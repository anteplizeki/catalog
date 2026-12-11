#!/usr/bin/env python3
"""Katalog sitesini üretir: catalogs/<klasör>/*.pdf -> _site/

Neden böyle: Bakımı teknik bilgi gerektirmesin diye kaynakta yalnızca PDF
tutuyoruz. Sayfa görselleri her yayında GitHub Actions içinde PDF'ten yeniden
üretiliyor; böylece depoya binlerce görsel commit'lemek ve PDF ile görselin
birbirinden kopması gibi sorunlar olmuyor.

Gerekenler: pdftoppm/pdfinfo (poppler-utils) ve cwebp (webp). cwebp yoksa
ImageMagick 'convert' ile devam eder.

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


def load_meta(folder):
    f = folder / "catalog.json"
    meta = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    meta.setdefault("title", folder.name.replace("-", " ").replace("_", " ").title())
    meta.setdefault("subtitle", "")
    meta.setdefault("order", 999)
    meta.setdefault("listed", True)
    return meta


def fill(template, values):
    for k, v in values.items():
        template = template.replace("{{" + k + "}}", v)
    return template


def build(out):
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(SITE_SRC / "assets", out / "assets")
    viewer_tpl = (SITE_SRC / "viewer.html").read_text(encoding="utf-8")
    index_tpl = (SITE_SRC / "index.html").read_text(encoding="utf-8")

    catalogs = []
    for folder in sorted(p for p in CATALOGS.iterdir() if p.is_dir()):
        pdfs = sorted(folder.glob("*.pdf"))
        if not pdfs:
            continue
        pdf = pdfs[0]
        meta = load_meta(folder)
        slug = slugify(folder.name)
        print(f"• {folder.name} -> /{slug}/  ({pdf.name})", flush=True)
        dest = out / slug
        pages, pw, ph = pdf_info(pdf)
        count = render_pages(pdf, dest / "pages", pw)
        shutil.copy2(pdf, dest / pdf.name)
        size_mb = pdf.stat().st_size / 1_000_000

        data = {
            "title": meta["title"],
            "subtitle": meta["subtitle"],
            "pages": count,
            "ratio": round(pw / ph, 4),
            "pdf": pdf.name,
            "pdfSize": f"{size_mb:.0f} MB" if size_mb >= 1 else f"{size_mb * 1000:.0f} KB",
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
