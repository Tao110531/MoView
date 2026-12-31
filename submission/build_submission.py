# -*- coding: utf-8 -*-
"""把 submission/ 下的 Markdown 排成正式 Word 文档。

复用 mol3d_doc/build_docx.py 的排版基元（封面、页眉页脚、表格、图片），
只把封面的「摘要面板」改成从 front matter 读取，便于这两份文档共用。

用法：python build_submission.py all
      python build_submission.py 讲稿 报告
"""
from __future__ import annotations

import os
import re
import sys

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "mol3d_doc"))

import build_docx as B  # noqa: E402

M = B.M
JP = "·"

DOCS = {
    "讲稿": ("讲稿_课堂汇报.md", "分子式转三维结构_课堂汇报讲稿.docx"),
    "报告": ("报告_第15周.md", "专业导论第15周项目进展报告.docx"),
}


def build_cover(doc, meta):
    band = doc.add_paragraph()
    band.paragraph_format.space_before = Pt(0)
    band.paragraph_format.space_after = Pt(0)
    band.paragraph_format.line_spacing = Pt(16)
    run = band.add_run(" ")
    run.font.size = Pt(8)
    B.shade_paragraph(band, "1F3864")

    gap = doc.add_paragraph()
    gap.paragraph_format.space_after = Pt(0)
    gap.paragraph_format.line_spacing = Pt(1)
    gap.add_run(" ").font.size = Pt(30)

    tag = doc.add_paragraph()
    tag.paragraph_format.space_after = Pt(10)
    r = tag.add_run(meta.get("tag", ""))
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=10.5, bold=True,
                   color=RGBColor(0xC0, 0x56, 0x21))

    title = doc.add_paragraph()
    title.paragraph_format.space_after = Pt(6)
    title.paragraph_format.line_spacing = 1.15
    r = title.add_run(meta.get("title", ""))
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=27, bold=True, color=B.NAVY)

    subtitle = doc.add_paragraph()
    subtitle.paragraph_format.space_after = Pt(18)
    r = subtitle.add_run(meta.get("subtitle", ""))
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=14, color=B.GREY)

    rule = doc.add_paragraph()
    rule.paragraph_format.space_before = Pt(0)
    rule.paragraph_format.space_after = Pt(18)
    B.bottom_border(rule, color="1F3864", sz=12, space=1)

    for label, value in (
        ("作者", meta.get("authors", "")),
        ("日期", meta.get("date", "")),
        ("版本", meta.get("version", "")),
    ):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.3
        r = p.add_run(label + "　")
        M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=10, bold=True, color=B.GREY)
        r = p.add_run(value)
        M.set_run_font(r, size=10.5, color=B.INK)

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(0)
    spacer.add_run(" ").font.size = Pt(42)

    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cell = table.rows[0].cells[0]
    cell.width = Cm(B.CONTENT_W)
    table.columns[0].width = Cm(B.CONTENT_W)
    B.shade_cell(cell, "F2F5F9")

    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run(meta.get("cover_title", "这份文档说了什么"))
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=10, bold=True, color=B.NAVY)

    points = [x.strip() for x in meta.get("cover_points", "").split("｜") if x.strip()]
    for line in points:
        p = cell.add_paragraph()
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.35
        r = p.add_run("· ")
        M.set_run_font(r, size=9.5, bold=True, color=B.NAVY)
        r = p.add_run(line)
        M.set_run_font(r, size=9.5, color=RGBColor(0x40, 0x4A, 0x5C))

    tail = cell.add_paragraph()
    tail.paragraph_format.space_before = Pt(2)
    tail.paragraph_format.space_after = Pt(10)
    r = tail.add_run(meta.get("cover_note", ""))
    M.set_run_font(r, size=8.5, color=B.LIGHT)

    doc.add_page_break()


WIDTH_HINT = re.compile(r"^(?P<cap>.*?)\s*\|\s*(?P<w>\d+(?:\.\d+)?)\s*$")


def add_image(doc, path, caption):
    """同 build_docx.add_image，但允许在图注末尾用「|15」指定宽度（厘米）。"""
    m = WIDTH_HINT.match(caption)
    width_cm = float(m.group("w")) if m else 16.0
    if m:
        caption = m.group("cap")
    with Image.open(path) as im:
        px_w, px_h = im.size
    width_cm = min(B.CONTENT_W, width_cm)
    height_cm = width_cm * px_h / px_w

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(path, width=Cm(width_cm), height=Cm(height_cm))

    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_after = Pt(10)
    M.add_inline(cap, caption, size=8.5, color=B.GREY)


def keep_rows(doc):
    """表格行不跨页断开：断在半行上比整个挪到下一页难看得多。"""
    for table in doc.tables:
        for row in table.rows:
            trPr = row._tr.get_or_add_trPr()
            if trPr.find(qn("w:cantSplit")) is None:
                trPr.insert(0, OxmlElement("w:cantSplit"))


def main(names):
    B.build_cover = build_cover
    B.add_image = add_image
    B.HERE = HERE
    for name in names:
        src, dst = DOCS[name]
        src_path = os.path.join(HERE, src)
        dst_path = os.path.join(ROOT, dst)
        B.build(src_path, dst_path)
        with open(src_path, encoding="utf-8") as fh:
            meta, _ = B.parse_front_matter(fh.read().split("\n"))
        doc = Document(dst_path)
        doc.core_properties.comments = meta.get("tag", "")
        doc.core_properties.keywords = "专业导论, 实践大作业, 分子三维结构"
        keep_rows(doc)
        doc.save(dst_path)


if __name__ == "__main__":
    args = sys.argv[1:] or ["all"]
    if args == ["all"]:
        args = list(DOCS)
    main(args)
