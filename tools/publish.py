"""Render the white paper as a static reader and a print edition."""
import re
import subprocess
from html import escape
from pathlib import Path
from io import BytesIO
from markdown_it import MarkdownIt
from pypdf import PdfReader, PdfWriter

root = Path(__file__).resolve().parents[1]
out = root / "docs"
md = MarkdownIt().enable("table")
src = (root / "WHITEPAPER.md").read_text()
head, *body = src[src.index("# Klipd DAO"):].strip().split("\n## ")
title, subtitle, byline = (s.strip("# *") for s in head.strip().split("\n\n"))
author, version, date = byline.split(" · ")
edition = version.split()[-1]
repo = "https://github.com/lohanmangaka/klipd-dao"
pdf_file = "Klipd-DAO-Whitepaper.pdf"
captions = [
    "How the vault moves funds", "A 100-place campaign", "Earnings after delivery",
    "Verifying a platform report", "Two review windows", "A signed commission split",
    "Where the deposit goes", "Burn or pay the full fee", "The limits of a vote",
]
labels = ["Overview","Campaigns","Rewards","Evidence","Disputes","Agencies","Accounting","KLIPD","Governance"]
sections = []
for part in body:
    heading, text = part.split("\n", 1)
    num, label = heading.split(". ", 1)
    sections.append((int(num), label, text.strip()))
brand = '<img src="art/klipd.svg" width="34" height="34" alt="">Klipd'
download = ('<a class="download" href="' + pdf_file + '" download>Download PDF '
            '<svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" '
            'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            '<path d="M9 2v10M5 8l4 4 4-4M2 12v4h14v-4"/></svg></a>')


def web():
    nav, articles = [], []
    for i, label, text in sections:
        num = f"{i:02}"
        nav.append(f'<a href="#s{num}"><small>{num}</small>{escape(label)}</a>')
        before, alt, source, after = re.split(r'!\[([^\]]+)\]\((docs/art/[^)]+)\)',text)
        image = (root / source).read_text().strip()
        image = re.sub(r'width="760" height="[0-9]+"', '', image, count=1)
        caption = captions[i-1]
        figure = f"""<figure><figcaption><span>Fig. {num}</span> {caption}</figcaption>
<button class="expand" aria-label="Enlarge figure {num}. {escape(alt)}">{image}</button></figure>"""
        content = md.render(before.strip()) + figure + md.render(after.strip())
        content = content.replace("<table>", '<div class="table"><table>').replace("</table>", "</table></div>")
        articles.append(f"""<section id="s{num}" class="sheet">
<div class="running"><b>{brand} DAO</b><span>White paper &nbsp; / &nbsp; {edition}</span></div>
<div class="story"><div class="kicker"><span>{num}</span>{labels[i-1]}</div>
<h2>{escape(label)}</h2>{content}</div>
<div class="folio"><span>{author} &nbsp; / &nbsp; {date}</span><b>{num} &nbsp; / &nbsp; 09</b></div>
</section>""")
    page = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} — White paper by {author}</title>
<meta name="author" content="{author}">
<meta name="description" content="{subtitle}. An illustrated proposal for USDC campaign vaults, verification, agency margins and governance.">
<meta name="theme-color" content="#000000">
<meta property="og:title" content="Klipd DAO — White paper">
<meta property="og:description" content="{subtitle}. An illustrated proposal by {author}.">
<meta property="og:image" content="https://lohanmangaka.github.io/klipd-dao/art/banner.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="art/klipd.svg" type="image/svg+xml">
<link rel="preload" href="art/inter-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="paper.css">
<script src="reader.js" defer></script></head><body>
<a class="skip" href="#s01">Skip to paper</a>
<header id="top">
<div class="wrap bar"><a class="brand" href="https://klipd.fun/">{brand}</a>
<div class="utilities"><a href="{repo}">GitHub ↗</a>{download}</div>
<div class="print-only">Protocol proposal &nbsp; / &nbsp; {edition}</div></div>
<div class="wrap hero">
<div class="intro"><div class="eyebrow">White paper <i></i> {edition}</div>
<h1>Klipd <em>DAO</em></h1><p>{subtitle.replace("short-form", "<span>short-form</span>")}</p>
<div class="by"><strong>{author}</strong><span>{date}</span></div>
<a class="begin" href="#s01">Read the paper <span>↓</span></a></div>
<img class="cover" src="art/cover.svg" alt="" width="760" height="520">
<div class="imprint"><b>klipd.fun</b><span>Base &nbsp; / &nbsp; Native USDC</span></div>
</div></header>
<div class="wrap reading">
<aside><nav aria-label="Table of contents"><div class="eyebrow">Contents</div>
{''.join(nav)}
<a class="extra" href="{repo}/blob/main/Klipd_Protocol_Base.md">Technical specification ↗</a>
</nav></aside>
<main>{''.join(articles)}</main></div>
<footer><div class="wrap bar"><span>© 2026 {author} · <a href="{repo}/blob/main/LICENSE">MIT License</a></span><a href="#top">Back to top ↑</a></div></footer>
<dialog aria-label="Expanded diagram"><div><span></span><button aria-label="Close">Close ×</button></div><div class="zoom"></div></dialog>
</body></html>
"""
    (out / "index.html").write_text(page)


def pdf():
    chrome = subprocess.run(["node",str(root/"tools/render.cjs")], check=True, stdout=subprocess.PIPE)
    paper = PdfReader(BytesIO(chrome.stdout))
    if len(paper.pages) != 10:
        raise ValueError("Expected exactly ten pages")
    writer = PdfWriter(clone_from=paper)
    writer.add_metadata({"/Title":f"{title} — {subtitle}", "/Author":author,
                         "/Subject":f"{version} · {date} · Protocol proposal", "/Creator":"Klipd DAO"})
    writer.add_outline_item("Klipd DAO",0)
    for index, label, _ in sections:
        writer.add_outline_item(f"{index:02}   {label}",index)
    writer.write(out / pdf_file)


if __name__ == "__main__":
    web()
    pdf()
