"""Build the static reader and a paginated PDF from the same Markdown."""
import os
from datetime import datetime, timezone
from pathlib import Path
from html import escape
from markdown_it import MarkdownIt
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.pagesizes import A4
from reportlab.platypus import Paragraph, Table, TableStyle

root = Path(__file__).resolve().parents[1]
out = root / "docs"
md = MarkdownIt().enable("table")
src = (root / "WHITEPAPER.md").read_text()
head, *body = src.strip().split("\n## ")
title, subtitle, byline = (s.strip("# *") for s in head.strip().split("\n\n"))
author, version, date = byline.split(" · ")
sections = []
for part in body:
    heading, text = part.split("\n", 1)
    num, label = heading.split(". ", 1)
    sections.append((num.zfill(2), label, text.strip()))
repo = "https://github.com/lohanmangaka/klipd-dao"
pdf_file = "Klipd-DAO-Whitepaper.pdf"


def web():
    nav, articles = [], []
    for num, label, text in sections:
        nav.append(f'<a href="#s{num}"><small>{num}</small>{escape(label)}</a>')
        content = md.render(text).replace("<table>", '<div class="table"><table>').replace("</table>", "</table></div>")
        articles.append(f'<section id="s{num}"><h2><span>{num}</span>{escape(label)}</h2>{content}</section>')
    page = f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} — White paper by {author}</title>
<meta name="author" content="{author}">
<meta name="description" content="{subtitle}. Read the proposal for USDC campaign vaults, evidence, agency margins and governance.">
<meta name="theme-color" content="#101d34">
<link rel="stylesheet" href="paper.css">
</head><body>
<a class="skip" href="#s01">Skip to paper</a>
<header id="top">
<div class="wrap bar"><a class="brand" href="#top"><i aria-hidden="true"></i>Klipd DAO</a>
<div><a href="{repo}">GitHub ↗</a><a class="button" href="{pdf_file}" download>Download PDF ↓</a></div></div>
<div class="wrap cover">
<div><div class="label">White paper v0.1 &nbsp; / &nbsp; Protocol proposal</div>
<h1>{title}</h1><p>{subtitle}</p>
<div class="by"><b>{author}</b> &nbsp; · &nbsp; {date}</div></div>
<div class="film" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
</div></header>
<div class="wrap reading">
<aside><nav aria-label="Table of contents"><div class="label">Contents</div>
{''.join(nav)}
<a class="extra" href="{repo}/blob/main/Klipd_Protocol_Base.md">Technical specification ↗</a>
</nav></aside>
<main>{''.join(articles)}</main></div>
<footer><div class="wrap bar"><span>© 2026 {author} · <a href="{repo}/blob/main/LICENSE">MIT License</a></span><a href="#top">Back to top ↑</a></div></footer>
</body></html>
"""
    (out / "index.html").write_text(page)


def pdf():
    base = Path("/usr/share/fonts/truetype/dejavu")
    for font, file in (("Text", "DejaVuSerif"), ("Bold", "DejaVuSerif-Bold"),
                       ("Sans", "DejaVuSans"), ("Heavy", "DejaVuSans-Bold")):
        pdfmetrics.registerFont(TTFont(font, str(base / (file + ".ttf"))))
    pdfmetrics.registerFontFamily("Text", normal="Text", bold="Bold")
    w, h = A4
    m, width = 49, w - 98
    ink, blue, cyan, muted, light, white = (
        HexColor("#" + s) for s in ("101D34", "1B4ED1", "93F4DD", "485E76", "EBF2FB", "FFFFFF")
    )
    published = datetime.strptime(date, "%d %B %Y").replace(tzinfo=timezone.utc)
    os.environ["SOURCE_DATE_EPOCH"] = str(int(published.timestamp()))
    c = Canvas(str(out / pdf_file), pagesize=A4, invariant=True, pageCompression=1)
    c.setTitle(title + " — " + subtitle)
    c.setAuthor(author)
    c.setSubject(version + " · " + date + " · Protocol proposal")
    c.setCreator("Klipd DAO")

    def string(x, y, s, font="Sans", size=10, color=ink, right=False):
        c.setFont(font, size)
        c.setFillColor(color)
        draw = c.drawRightString if right else c.drawString
        draw(x, y, s)

    def line(y, color=light):
        c.setStrokeColor(color)
        c.setLineWidth(1)
        c.line(m, y, w - m, y)

    def index_page(key, text):
        c.bookmarkPage(key)
        c.addOutlineEntry(text, key, level=0)

    index_page("title", title)
    c.setFillColor(ink)
    c.rect(0, 0, w, h, fill=1, stroke=0)
    string(m, h-57, "PROTOCOL PROPOSAL", "Heavy", 10, cyan)
    string(w-m, h-57, version.upper(), "Heavy", 10, white, True)
    line(h-76, muted)
    string(m-4, h-176, title, "Heavy", 73, white)
    string(m, h-224, "A permissionless market for", "Text", 22, white)
    string(m, h-255, "short-form video rewards on Base", "Text", 22, white)
    c.saveState()
    c.translate(26, 230)
    c.skew(0, 21)
    for i, color in enumerate(["173164", "1E448C", "2459DD", "4F82FF", "93F4DD"]):
        c.setFillColor(HexColor("#"+color))
        x = i*85
        c.rect(x, 0, 75, 232, stroke=0, fill=1)
        c.setFillColor(ink)
        for j in range(5):
            for y in (9, 216):
                c.rect(x+7+13*j, y, 9, 7, stroke=0, fill=1)
    c.restoreState()
    line(157, muted)
    string(m, 120, "AUTHOR", "Heavy", 9, cyan)
    string(m, 85, author, "Heavy", 19, white)
    string(w-m, 85, date, "Sans", 12, white, True)
    string(m, 42, repo.split("//")[1], "Sans", 10, cyan)
    c.linkURL(repo, (m, 39, m+200, 55))
    c.showPage()

    def para(fragment, font="Text", size=11, leading=16, color=ink, align=0):
        html = md.renderInline(fragment)
        html = html.replace("<strong>", "<b>").replace("</strong>", "</b>")
        html = html.replace('<a href=', '<a color="#1B4ED1" href=')
        return Paragraph(html, ParagraphStyle("paper", fontName=font, fontSize=size,
                         leading=leading, textColor=color, alignment=align))

    def blocks(text, scale):
        for block in text.split("\n\n"):
            if block.startswith("|"):
                rows = [[x.strip() for x in row.strip("|").split("|")] for row in block.splitlines()]
                aligns = [2 if x.endswith(":") else 0 for x in rows.pop(1)]
                ratios = {2: [0.32, 0.68], 3: [0.32, 0.40, 0.28], 4: [0.43, 0.20, 0.17, 0.20]}[len(aligns)]
                data = [[para(val, "Sans" if i else "Heavy", 9*scale, 12*scale,
                              ink if i else white, aligns[k]) for k, val in enumerate(row)]
                        for i, row in enumerate(rows)]
                item = Table(data, colWidths=[width * v for v in ratios], style=TableStyle([
                    ("BACKGROUND", (0,0), (-1,0), ink),
                    ("ROWBACKGROUNDS", (0,1), (-1,-1), [light, HexColor("#F8FAFD")]),
                    ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
                    ("TOPPADDING", (0,0), (-1,-1), 7*scale),
                    ("BOTTOMPADDING", (0,0), (-1,-1), 7*scale),
                ]))
                yield item, 3, 16
            elif block.startswith("> "):
                q = para(block[2:], "Heavy", 11.5*scale, 17*scale, ink)
                item = Table([[q]], colWidths=[width], style=TableStyle([
                    ("BACKGROUND", (0,0), (-1,-1), HexColor("#DDF9F1")),
                    ("LINEBEFORE", (0,0), (-1,-1), 3, HexColor("#20917D")),
                    ("LEFTPADDING", (0,0), (-1,-1), 15),
                    ("RIGHTPADDING", (0,0), (-1,-1), 15),
                    ("TOPPADDING", (0,0), (-1,-1), 13),
                    ("BOTTOMPADDING", (0,0), (-1,-1), 13),
                ]))
                yield item, 5, 17
            elif block.startswith("### "):
                yield para(block[4:], "Heavy", 13*scale, 17*scale, blue), 7, 7
            else:
                yield para(block, "Text", 11.1*scale, 16.8*scale), 0, 12

    for num, label, text in sections:
        index_page("p"+num, num+"   "+label)
        string(m, h-43, "KLIPD DAO", "Heavy", 10, blue)
        string(w-m, h-43, "WHITE PAPER     /     v0.1", "Sans", 9, muted, True)
        line(h-57)
        string(m, h-99, num, "Heavy", 18, blue)
        size = min(22, (width-47)*100/pdfmetrics.stringWidth(label, "Heavy", 100))
        string(m+43, h-99, label, "Heavy", size)
        top = h-128
        for scale in (1.06, 1.03, 1, 0.97, 0.94, 0.91, 0.88):
            y = top
            items = []
            for item, before, after in blocks(text, scale):
                y -= before + item.wrap(width, h)[1]
                items.append((item,y))
                y -= after
            if y >= 62:
                break
        if y < 62:
            raise ValueError("Content overflow in section " + num)
        print(f"Section {num}   scale {scale}   clearance {y-62:.1f}pt")
        for item, y in items:
            item.drawOn(c, m, y)
        line(57)
        string(m, 34, author + "     /     " + date, "Sans", 9, muted)
        string(w-m, 34, num+"   /   "+str(len(sections)).zfill(2), "Heavy", 9, ink, True)
        c.showPage()
    c.save()


if __name__ == "__main__":
    web()
    pdf()
