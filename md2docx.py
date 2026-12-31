"""把工作区里的 Markdown 构思稿转换成排版好的 Word 文档。

用法：
    python md2docx.py <input.md> <output.docx>

支持的 Markdown 子集：# 标题、表格、- 列表（可缩进）、1. 有序列表、
> 引用、``` 代码块、--- 分隔线、**加粗**、`行内代码`。
"""

from __future__ import annotations

import re
import sys

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

CN_BODY = "宋体"
CN_HEAD = "黑体"
EN_BODY = "Times New Roman"
EN_CODE = "Consolas"

INLINE_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`)")


# ---------------------------------------------------------------- 基础排版


def set_run_font(run, *, cn=CN_BODY, en=EN_BODY, size=None, bold=None, color=None):
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color
    run.font.name = en
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), en)
    rfonts.set(qn("w:hAnsi"), en)
    rfonts.set(qn("w:eastAsia"), cn)


def shade(paragraph, hex_fill):
    ppr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    ppr.append(shd)


def left_bar(paragraph, hex_color="8FA9C4"):
    ppr = paragraph._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "18")
    left.set(qn("w:space"), "8")
    left.set(qn("w:color"), hex_color)
    borders.append(left)
    ppr.append(borders)


def add_inline(paragraph, text, *, size=10.5, color=None, base_bold=False):
    """把一段带 **加粗** / `代码` 的文本写进段落。"""
    for part in INLINE_RE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            run = paragraph.add_run(part[2:-2])
            set_run_font(run, size=size, bold=True, color=color or RGBColor(0x1A, 0x1A, 0x1A))
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            run = paragraph.add_run(part[1:-1])
            set_run_font(run, cn=CN_BODY, en=EN_CODE, size=size - 0.5,
                         color=RGBColor(0xB0, 0x30, 0x30))
        else:
            run = paragraph.add_run(part)
            set_run_font(run, size=size, bold=base_bold or None, color=color)


def tight(paragraph, before=0, after=4, spacing=1.35):
    pf = paragraph.paragraph_format
    pf.space_before = Pt(before)
    pf.space_after = Pt(after)
    pf.line_spacing = spacing
    return paragraph


def heading(doc, level, text):
    p = doc.add_paragraph()
    if level == 1:
        size, before, after = 19, 0, 10
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif level == 2:
        size, before, after = 14.5, 18, 8
    elif level == 3:
        size, before, after = 12, 12, 5
    else:
        size, before, after = 11, 9, 4
    run = p.add_run(text)
    set_run_font(run, cn=CN_HEAD, en=CN_HEAD, size=size, bold=True,
                 color=RGBColor(0x1F, 0x38, 0x64))
    tight(p, before=before, after=after, spacing=1.25)
    p.paragraph_format.keep_with_next = True
    return p


def body(doc, text, *, indent=0.0, size=10.5, before=0, after=5):
    p = doc.add_paragraph()
    if indent:
        p.paragraph_format.left_indent = Cm(indent)
    add_inline(p, text, size=size)
    tight(p, before=before, after=after)
    return p


def bullet(doc, text, depth=0):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.75 + 0.6 * depth)
    p.paragraph_format.first_line_indent = Cm(-0.42)
    mark = "· " if depth else "• "
    run = p.add_run(mark)
    set_run_font(run, size=10.5, color=RGBColor(0x1F, 0x38, 0x64), bold=True)
    add_inline(p, text, size=10.5)
    tight(p, after=3)
    return p


def ordered(doc, number, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.85)
    p.paragraph_format.first_line_indent = Cm(-0.55)
    run = p.add_run(f"{number}. ")
    set_run_font(run, size=10.5, bold=True, color=RGBColor(0x1F, 0x38, 0x64))
    add_inline(p, text, size=10.5)
    tight(p, after=3)
    return p


def quote(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.6)
    p.paragraph_format.right_indent = Cm(0.3)
    add_inline(p, text, size=9.5, color=RGBColor(0x50, 0x50, 0x50))
    tight(p, before=2, after=7)
    shade(p, "F2F5F9")
    left_bar(p)
    return p


def code_block(doc, lines):
    for index, line in enumerate(lines):
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Cm(0.5)
        run = p.add_run(line if line else " ")
        set_run_font(run, cn=CN_BODY, en=EN_CODE, size=8.5,
                     color=RGBColor(0x33, 0x33, 0x33))
        tight(p, before=0, after=0, spacing=1.15)
        shade(p, "F5F5F5")
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def rule(doc):
    p = doc.add_paragraph()
    ppr = p._p.get_or_add_pPr()
    borders = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "D0D7DE")
    borders.append(bottom)
    ppr.append(borders)
    tight(p, before=6, after=10)


def display_len(text):
    """按中日韩字符占两格估算显示宽度。"""
    plain = re.sub(r"\*\*|`", "", text)
    return sum(2 if ord(ch) > 0x2E80 else 1 for ch in plain)


def column_widths(rows, total_cm, min_cm=1.7):
    """按内容长度分配列宽：星标列按字数定宽，其余列按内容加权分配。"""
    ncols = max(len(r) for r in rows)
    sample = rows[1:] if len(rows) > 1 else rows
    fixed = {}
    for col in range(ncols):
        values = [r[col].strip() for r in sample if col < len(r) and r[col].strip()]
        if values and all(v and set(v) == {"★"} for v in values):
            most = max(len(v) for v in values)
            fixed[col] = most * 0.30 + 0.55

    free = [c for c in range(ncols) if c not in fixed]
    remaining = total_cm - sum(fixed.values())
    weights = []
    for col in free:
        lens = [display_len(r[col]) for r in rows if col < len(r)]
        mean = sum(lens) / len(lens) if lens else 4
        weights.append(max(mean, 3.0) ** 0.75)

    total_w = sum(weights) or 1.0
    widths = {col: max(remaining * w / total_w, min_cm) for col, w in zip(free, weights)}

    # 钳制后若超宽，按比例从最宽的列里扣回来
    overflow = sum(widths.values()) - remaining
    while overflow > 0.01 and free:
        room = max(free, key=lambda i: widths[i])
        take = min(overflow, max(widths[room] - min_cm, 0))
        if take <= 0.01:
            break
        widths[room] -= take
        overflow -= take

    widths.update(fixed)
    return [Cm(widths[col]) for col in range(ncols)]


def split_row(line):
    cells = line.strip().strip("|").split("|")
    return [c.strip() for c in cells]


def is_separator(line):
    return bool(re.fullmatch(r"\|[\s:|-]+\|", line.strip()))


def add_table(doc, rows, total_cm=16.2):
    header, data = rows[0], rows[1:]
    width = max(len(r) for r in rows)
    table = doc.add_table(rows=0, cols=width)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False

    widths = column_widths(rows, total_cm)
    tbl_pr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tbl_pr.append(layout)
    for col, col_width in enumerate(widths):
        table.columns[col].width = col_width

    def fill(cells_src, is_header):
        row = table.add_row()
        tr_pr = row._tr.get_or_add_trPr()
        cant_split = OxmlElement("w:cantSplit")
        tr_pr.append(cant_split)
        if is_header:
            tr_pr.append(OxmlElement("w:tblHeader"))

        for idx in range(width):
            cell = row.cells[idx]
            cell.width = widths[idx]
            text = cells_src[idx] if idx < len(cells_src) else ""
            para = cell.paragraphs[0]
            tight(para, before=1.5, after=1.5, spacing=1.18)
            if is_header:
                para.alignment = WD_ALIGN_PARAGRAPH.CENTER
            if not text:
                continue
            for part in INLINE_RE.split(text):
                if not part:
                    continue
                if part.startswith("**") and part.endswith("**") and len(part) > 4:
                    run = para.add_run(part[2:-2])
                    set_run_font(run, cn=CN_HEAD if is_header else CN_BODY,
                                 size=8.5, bold=True)
                elif part.startswith("`") and part.endswith("`") and len(part) > 2:
                    run = para.add_run(part[1:-1])
                    set_run_font(run, en=EN_CODE, size=8, color=RGBColor(0xB0, 0x30, 0x30))
                else:
                    run = para.add_run(part)
                    set_run_font(run, cn=CN_HEAD if is_header else CN_BODY,
                                 size=8.5, bold=True if is_header else None)

            if is_header:
                tc_pr = cell._tc.get_or_add_tcPr()
                shd = OxmlElement("w:shd")
                shd.set(qn("w:val"), "clear")
                shd.set(qn("w:color"), "auto")
                shd.set(qn("w:fill"), "E8EDF4")
                tc_pr.append(shd)

    fill(header, True)
    for row_data in data:
        fill(row_data, False)

    # 表格后留一点空隙，避免与正文贴死
    spacer = doc.add_paragraph()
    tight(spacer, before=0, after=0, spacing=1.0)
    spacer.add_run("").font.size = Pt(4)


# ---------------------------------------------------------------- 主流程


def convert(md_path: str, docx_path: str) -> None:
    with open(md_path, encoding="utf-8") as handle:
        lines = handle.read().splitlines()

    doc = Document()
    section = doc.sections[0]
    section.page_height = Cm(29.7)
    section.page_width = Cm(21.0)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.4)
    section.right_margin = Cm(2.4)

    normal = doc.styles["Normal"]
    normal.font.name = EN_BODY
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), CN_BODY)

    ordered_counter = 0
    index = 0
    while index < len(lines):
        raw = lines[index]
        line = raw.rstrip()
        stripped = line.strip()

        # 代码块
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

        # 表格
        if stripped.startswith("|") and stripped.endswith("|"):
            ordered_counter = 0
            block = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                block.append(lines[index].strip())
                index += 1
            rows = [split_row(b) for b in block if not is_separator(b)]
            if rows:
                add_table(doc, rows)
            continue

        # 标题
        match = re.match(r"^(#{1,4})\s+(.*)$", stripped)
        if match:
            ordered_counter = 0
            level = len(match.group(1))
            heading(doc, level, match.group(2).strip())
            if level == 1:
                rule(doc)
            index += 1
            continue

        # 分隔线
        if re.fullmatch(r"-{3,}|\*{3,}", stripped):
            ordered_counter = 0
            rule(doc)
            index += 1
            continue

        # 引用
        if stripped.startswith(">"):
            ordered_counter = 0
            quote(doc, stripped.lstrip("> ").strip())
            index += 1
            continue

        # 列表
        indent_match = re.match(r"^(\s*)([-*])\s+(.*)$", line)
        if indent_match:
            ordered_counter = 0
            depth = len(indent_match.group(1)) // 2
            bullet(doc, indent_match.group(3).strip(), depth=depth)
            index += 1
            continue

        ordered_match = re.match(r"^(\s*)(\d+)\.\s+(.*)$", line)
        if ordered_match:
            ordered_counter += 1
            ordered(doc, ordered_counter, ordered_match.group(3).strip())
            index += 1
            continue

        # 普通段落
        ordered_counter = 0
        body(doc, stripped)
        index += 1

    doc.core_properties.title = "专业导论实践大作业 · 初步构思与六周路线图"
    doc.core_properties.author = "创作于 DSH 会话"
    doc.save(docx_path)


if __name__ == "__main__":
    convert(sys.argv[1], sys.argv[2])
    print("saved:", sys.argv[2])
