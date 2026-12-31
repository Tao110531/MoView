# -*- coding: utf-8 -*-
"""把 mol3d_technical_plan.md 排成正式 Word 文档（封面、图、页码、表格）。

用法：python build_docx.py [input.md] [output.docx]
依赖：python-docx、Pillow；排版基元复用工作区的 md2docx.py。
"""
from __future__ import annotations

import os
import re
import sys

from PIL import Image
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import md2docx as M  # noqa: E402

NAVY = RGBColor(0x1F, 0x38, 0x64)
INK = RGBColor(0x22, 0x28, 0x33)
GREY = RGBColor(0x5B, 0x6B, 0x82)
LIGHT = RGBColor(0x8A, 0x94, 0xA6)

CONTENT_W = 15.8  # cm


# ---------------------------------------------------------------- 基础辅助


def shade_paragraph(p, fill):
    ppr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    ppr.append(shd)


def bottom_border(p, color="D0D7DE", sz=6, space=4):
    ppr = p._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), str(sz))
    bottom.set(qn("w:space"), str(space))
    bottom.set(qn("w:color"), color)
    borders.append(bottom)
    ppr.append(borders)


def shade_cell(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def no_borders(table):
    tbl_pr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "nil")
        borders.append(el)
    tbl_pr.append(borders)


def add_page_field(paragraph, size=8.5):
    run = paragraph.add_run()
    M.set_run_font(run, size=size, color=LIGHT)
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_end)


def add_page_x_of_y(paragraph):
    def text(t):
        r = paragraph.add_run(t)
        M.set_run_font(r, size=8.5, color=LIGHT)

    def field(name):
        run = paragraph.add_run()
        M.set_run_font(run, size=8.5, color=LIGHT)
        b = OxmlElement("w:fldChar")
        b.set(qn("w:fldCharType"), "begin")
        i = OxmlElement("w:instrText")
        i.set(qn("xml:space"), "preserve")
        i.text = f" {name} "
        e = OxmlElement("w:fldChar")
        e.set(qn("w:fldCharType"), "end")
        run._r.append(b)
        run._r.append(i)
        run._r.append(e)

    text("第 ")
    field("PAGE")
    text(" 页 / 共 ")
    field("NUMPAGES")
    text(" 页")


# ---------------------------------------------------------------- 封面


def build_cover(doc, meta):
    # 顶部色带
    band = doc.add_paragraph()
    band.paragraph_format.space_before = Pt(0)
    band.paragraph_format.space_after = Pt(0)
    band.paragraph_format.line_spacing = Pt(16)
    run = band.add_run(" ")
    run.font.size = Pt(8)
    shade_paragraph(band, "1F3864")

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
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=27, bold=True, color=NAVY)

    subtitle = doc.add_paragraph()
    subtitle.paragraph_format.space_after = Pt(18)
    r = subtitle.add_run(meta.get("subtitle", ""))
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=14, color=GREY)

    rule = doc.add_paragraph()
    rule.paragraph_format.space_before = Pt(0)
    rule.paragraph_format.space_after = Pt(18)
    bottom_border(rule, color="1F3864", sz=12, space=1)

    for label, value in (
        ("作者", meta.get("authors", "")),
        ("日期", meta.get("date", "")),
        ("版本", meta.get("version", "")),
    ):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.3
        r = p.add_run(label + "　")
        M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=10, bold=True, color=GREY)
        r = p.add_run(value)
        M.set_run_font(r, size=10.5, color=INK)

    # 摘要面板
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(0)
    spacer.add_run(" ").font.size = Pt(42)

    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cell = table.rows[0].cells[0]
    cell.width = Cm(CONTENT_W)
    table.columns[0].width = Cm(CONTENT_W)
    shade_cell(cell, "F2F5F9")

    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    r = p.add_run("本文回答三个问题")
    M.set_run_font(r, cn=M.CN_HEAD, en=M.CN_HEAD, size=10, bold=True, color=NAVY)

    lines = [
        "外接 API 需要哪些：PubChem 为主干，3Dmol.js 负责渲染，其余按需接入。",
        "前端做什么：查询分流、候选列表、三维视图、对比与兜底。",
        "后端搭什么：FastAPI 薄封装，负责缓存、限流、密钥与静态托管。",
    ]
    for line in lines:
        p = cell.add_paragraph()
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.35
        r = p.add_run("· ")
        M.set_run_font(r, size=9.5, bold=True, color=NAVY)
        r = p.add_run(line)
        M.set_run_font(r, size=9.5, color=RGBColor(0x40, 0x4A, 0x5C))

    tail = cell.add_paragraph()
    tail.paragraph_format.space_before = Pt(2)
    tail.paragraph_format.space_after = Pt(10)
    r = tail.add_run("工作区：E:\\专业导论task　　内部技术资料")
    M.set_run_font(r, size=8.5, color=LIGHT)

    doc.add_page_break()


# ---------------------------------------------------------------- 页眉页脚


def build_header_footer(section, meta):
    section.different_first_page_header_footer = True

    header = section.header
    hp = header.paragraphs[0]
    r = hp.add_run(meta.get("title", "") + " · " + meta.get("subtitle", ""))
    M.set_run_font(r, size=8, color=LIGHT)
    bottom_border(hp, color="E3E8EF", sz=4, space=4)

    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_page_x_of_y(fp)


# ---------------------------------------------------------------- 正文元素


def add_image(doc, path, caption):
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    with Image.open(path) as im:
        px_w, px_h = im.size
    width_cm = min(CONTENT_W, 16.0)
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
    M.add_inline(cap, caption, size=8.5, color=GREY)


def add_table_w(doc, rows, widths_cm):
    """按指定列宽（cm）排表格，样式与 md2docx.add_table 保持一致。"""
    width = max(len(r) for r in rows)
    widths = [Cm(w) for w in widths_cm]
    if len(widths) < width:
        widths += [Cm(2.0)] * (width - len(widths))

    table = doc.add_table(rows=0, cols=width)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False

    tbl_pr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl_pr.append(layout)
    for col in range(width):
        table.columns[col].width = widths[col]

    def fill(cells_src, is_header):
        row = table.add_row()
        tr_pr = row._tr.get_or_add_trPr()
        if is_header:
            tr_pr.append(OxmlElement("w:cantSplit"))
            tr_pr.append(OxmlElement("w:tblHeader"))

        for idx in range(width):
            cell = row.cells[idx]
            cell.width = widths[idx]
            text = cells_src[idx] if idx < len(cells_src) else ""
            para = cell.paragraphs[0]
            M.tight(para, before=1.5, after=1.5, spacing=1.18)
            if is_header:
                para.alignment = WD_ALIGN_PARAGRAPH.CENTER
                para.paragraph_format.keep_with_next = True
            if not text:
                continue
            for part in M.INLINE_RE.split(text):
                if not part:
                    continue
                if part.startswith("**") and part.endswith("**") and len(part) > 4:
                    run = para.add_run(part[2:-2])
                    M.set_run_font(run, cn=M.CN_HEAD if is_header else M.CN_BODY,
                                   size=8.5, bold=True)
                elif part.startswith("`") and part.endswith("`") and len(part) > 2:
                    run = para.add_run(part[1:-1])
                    M.set_run_font(run, en=M.EN_CODE, size=8,
                                   color=RGBColor(0xB0, 0x30, 0x30))
                else:
                    run = para.add_run(part)
                    M.set_run_font(run, cn=M.CN_HEAD if is_header else M.CN_BODY,
                                   size=8.5, bold=True if is_header else None)

            if is_header:
                tc_pr = cell._tc.get_or_add_tcPr()
                shd = OxmlElement("w:shd")
                shd.set(qn("w:val"), "clear")
                shd.set(qn("w:color"), "auto")
                shd.set(qn("w:fill"), "E8EDF4")
                tc_pr.append(shd)

    fill(rows[0], True)
    for row_data in rows[1:]:
        fill(row_data, False)

    spacer = doc.add_paragraph()
    M.tight(spacer, before=0, after=0, spacing=1.0)
    spacer.add_run("").font.size = Pt(4)


def parse_front_matter(lines):
    meta, body = {}, lines
    if lines and lines[0].strip() == "---":
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
        for raw in lines[1:end]:
            if ":" in raw:
                k, v = raw.split(":", 1)
                meta[k.strip()] = v.strip()
        body = lines[end + 1:]
    return meta, body


def build_body(doc, lines):
    ordered_counter = 0
    pending_widths = []
    index = 0
    while index < len(lines):
        raw = lines[index]
        line = raw.rstrip()
        stripped = line.strip()

        if stripped.startswith("<!-- widths:"):
            inner = stripped[len("<!-- widths:"):].replace("-->", "").strip()
            pending_widths = [float(x) for x in inner.split(",") if x.strip()]
            index += 1
            continue

        if stripped == "<!-- pagebreak -->":
            doc.add_page_break()
            index += 1
            continue

        if stripped.startswith("```"):
            ordered_counter = 0
            block = []
            index += 1
            while index < len(lines) and not lines[index].strip().startswith("```"):
                block.append(lines[index].rstrip())
                index += 1
            code_block(doc, block)
            index += 1
            continue

        if not stripped:
            ordered_counter = 0
            index += 1
            continue

        # 图片
        m = re.match(r"^!\[(.*?)\]\((.*?)\)$", stripped)
        if m:
            ordered_counter = 0
            add_image(doc, os.path.join(HERE, m.group(2)), m.group(1))
            index += 1
            continue

        # 表格
        if stripped.startswith("|") and stripped.endswith("|"):
            ordered_counter = 0
            block = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                block.append(lines[index].strip())
                index += 1
            rows = [M.split_row(b) for b in block if not M.is_separator(b)]
            if rows:
                if pending_widths:
                    add_table_w(doc, rows, pending_widths)
                else:
                    M.add_table(doc, rows, total_cm=CONTENT_W)
            pending_widths = []
            continue

        # 标题（正文从二级开始）
        match = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if match:
            ordered_counter = 0
            level = len(match.group(1))
            M.heading(doc, level, match.group(2).strip())
            index += 1
            continue

        if re.fullmatch(r"-{3,}|\*{3,}", stripped):
            ordered_counter = 0
            M.rule(doc)
            index += 1
            continue

        if stripped.startswith(">"):
            ordered_counter = 0
            M.quote(doc, stripped.lstrip("> ").strip())
            index += 1
            continue

        indent_match = re.match(r"^(\s*)([-*])\s+(.*)$", line)
        if indent_match:
            ordered_counter = 0
            depth = len(indent_match.group(1)) // 2
            M.bullet(doc, indent_match.group(3).strip(), depth=depth)
            index += 1
            continue

        ordered_match = re.match(r"^(\s*)(\d+)\.\s+(.*)$", line)
        if ordered_match:
            ordered_counter += 1
            M.ordered(doc, ordered_counter, ordered_match.group(3).strip())
            index += 1
            continue

        ordered_counter = 0
        M.body(doc, stripped)
        index += 1


def code_block(doc, lines):
    """等宽代码块，行号省略；比 md2docx 的实现略窄，避免长行折行。"""
    for line in lines:
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Cm(0.45)
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.05
        run = p.add_run(line if line else " ")
        M.set_run_font(run, cn=M.CN_BODY, en=M.EN_CODE, size=8.0,
                       color=RGBColor(0x33, 0x33, 0x33))
        shade_paragraph(p, "F6F7F9")
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(4)
    spacer.add_run(" ").font.size = Pt(4)


def build(src, dst):
    with open(src, encoding="utf-8") as fh:
        meta, body = parse_front_matter(fh.read().splitlines())

    doc = Document()
    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.6)
    section.right_margin = Cm(2.6)
    section.header_distance = Cm(1.2)
    section.footer_distance = Cm(1.0)

    normal = doc.styles["Normal"]
    normal.font.name = M.EN_BODY
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), M.CN_BODY)
    normal.paragraph_format.line_spacing = 1.45

    build_header_footer(section, meta)
    build_cover(doc, meta)
    build_body(doc, body)

    # 去掉文末的空段落，避免表格后的占位段把文档顶出一张空白页
    body_el = doc.element.body
    for child in list(body_el)[::-1]:
        if child.tag == qn("w:sectPr"):
            continue
        if child.tag == qn("w:p") and not "".join(child.itertext()).strip():
            body_el.remove(child)
        else:
            break

    doc.core_properties.title = meta.get("title", "")
    doc.core_properties.subject = meta.get("subtitle", "")
    doc.core_properties.author = meta.get("authors", "")
    doc.core_properties.comments = "专业导论实践大作业技术方案"
    doc.save(dst)
    print("saved:", dst)


if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "mol3d_technical_plan.md")
    dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
        os.path.dirname(HERE), "输入分子式生成三维分子模型_技术方案.docx")
    build(src, dst)
