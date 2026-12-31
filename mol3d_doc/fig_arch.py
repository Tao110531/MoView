# -*- coding: utf-8 -*-
"""生成《分子式→三维分子模型》技术方案用的架构图（Pillow，无 matplotlib）。"""
from PIL import Image, ImageDraw, ImageFont

W, H = 1600, 900
NAVY = "#1F3864"
BLUE = "#2E5C8A"
TEAL = "#2C7A7B"
ORANGE = "#C05621"
INK = "#1A2233"
MUTED = "#5B6B82"
LINE = "#C9D4E3"
BG = "#FFFFFF"

FONT = "C:/Windows/Fonts/msyh.ttc"
FONT_B = "C:/Windows/Fonts/msyhbd.ttc"


def f(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT, size)


def fit(draw, text, font, max_w):
    while font.size > 10 and draw.textlength(text, font=font) > max_w:
        font = ImageFont.truetype(font.path, font.size - 1)
    return font


def wrap(draw, text, font, max_w):
    lines, cur = [], ""
    for ch in text:
        if draw.textlength(cur + ch, font=font) <= max_w:
            cur += ch
        else:
            lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines


def dashed_rect(draw, xy, color, width=2, dash=10, gap=7):
    x0, y0, x1, y1 = xy
    for x in range(x0, x1, dash + gap):
        draw.line([(x, y0), (min(x + dash, x1), y0)], fill=color, width=width)
        draw.line([(x, y1), (min(x + dash, x1), y1)], fill=color, width=width)
    for y in range(y0, y1, dash + gap):
        draw.line([(x0, y), (x0, min(y + dash, y1))], fill=color, width=width)
        draw.line([(x1, y), (x1, min(y + dash, y1))], fill=color, width=width)


def arrow(draw, x0, y0, x1, y1, color=MUTED, width=3, head=12):
    draw.line([(x0, y0), (x1, y1)], fill=color, width=width)
    if x0 == x1:
        s = 1 if y1 > y0 else -1
        draw.polygon([(x1, y1), (x1 - head * 0.7, y1 - s * head), (x1 + head * 0.7, y1 - s * head)], fill=color)
    else:
        s = 1 if x1 > x0 else -1
        draw.polygon([(x1, y1), (x1 - s * head, y1 - head * 0.7), (x1 - s * head, y1 + head * 0.7)], fill=color)


img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

# ---------------- 面板 ----------------
panels = [
    (30, 96, 545, 830, NAVY, "浏览器 · 前端（已实现）"),
    (610, 96, 1000, 830, ORANGE, "FastAPI 后端（可选）"),
    (1065, 96, 1570, 830, TEAL, "外部 API / 服务"),
]

for x0, y0, x1, y1, color, title in panels:
    d.rectangle([x0, y0, x1, y1], fill="#FAFBFD", outline=LINE, width=2)
    d.rectangle([x0, y0, x1, y0 + 54], fill=color)
    tf = fit(d, title, f(25, True), (x1 - x0) - 28)
    d.text((x0 + 16, y0 + 27), title, font=tf, fill="#FFFFFF", anchor="lm")

# 后端面板用虚线外框强调"可选"
dashed_rect(d, (606, 92, 1004, 834), ORANGE, width=2, dash=9, gap=6)

# ---------------- 面板内方块 ----------------
A_BOX = [
    ("查询入口", "分子式 · 名称 · 自然语言"),
    ("候选列表", "2D 缩略图卡片 · 最多 24 个"),
    ("3Dmol.js 双视图", "球棍 / 空间填充 / 线框"),
    ("状态与兜底", "9 s 超时 · 离线库 · 错误提示"),
]
B_BOX = [
    ("REST 路由", "/api/resolve · /api/molecule"),
    ("服务编排", "SQLite 缓存 · 限流 · 降级"),
    ("AI 增强（可选）", "自然语言解析 · 分子讲解"),
    ("静态托管", "index.html · vendor · data"),
]
C_BOX = [
    ("PubChem PUG REST", "必需 · 无 key · ≤5 次/秒"),
    ("NCI Cactus", "可选 · 3D 结构兜底"),
    ("DeepSeek API", "可选 · 需 key · 讲解"),
    ("jsDelivr CDN", "备用 · 3Dmol.js"),
]

for x0, x1, boxes, body_color in [
    (30, 545, A_BOX, NAVY),
    (610, 1000, B_BOX, ORANGE),
    (1065, 1570, C_BOX, TEAL),
]:
    y = 176
    for title, sub in boxes:
        bx0, bx1 = x0 + 24, x1 - 24
        d.rounded_rectangle([bx0, y, bx1, y + 116], radius=10, fill="#FFFFFF", outline=body_color, width=2)
        tf = fit(d, title, f(23, True), (bx1 - bx0) - 32)
        d.text((bx0 + 16, y + 30), title, font=tf, fill=body_color, anchor="lm")
        sf = fit(d, sub, f(17), (bx1 - bx0) - 32)
        d.text((bx0 + 16, y + 74), sub, font=sf, fill=MUTED, anchor="lm")
        y += 140

# 面板脚注
notes = [
    (30, 545, "零构建 · 单文件 HTML（1165 行）"),
    (610, 1000, "约 300 行 · 6 个文件"),
    (1065, 1570, "PubChem / Cactus 免费；DeepSeek 按量计费"),
]
for x0, x1, text in notes:
    nf = fit(d, text, f(17), (x1 - x0) - 48)
    d.text(((x0 + x1) / 2, 796), text, font=nf, fill=MUTED, anchor="mm")

# ---------------- 主链路箭头 ----------------
arrow(d, 545, 400, 604, 400)
arrow(d, 1004, 400, 1059, 400)
arrow(d, 1059, 448, 1004, 448)
arrow(d, 604, 448, 545, 448)

d.text((574, 378), "HTTPS", font=f(15), fill=MUTED, anchor="mb")
d.text((574, 470), "JSON", font=f(15), fill=MUTED, anchor="mt")
d.text((1032, 378), "上游", font=f(15), fill=MUTED, anchor="mb")
d.text((1032, 470), "SDF", font=f(15), fill=MUTED, anchor="mt")

# ---------------- 当前直连路径（虚线） ----------------
d.line([(287, 96), (287, 62), (1317, 62), (1317, 96)], fill=ORANGE, width=3)
d.polygon([(1317, 96), (1317 - 11, 96 - 16), (1317 + 11, 96 - 16)], fill=ORANGE)
label = "当前演示：浏览器直连 PubChem（CORS 允许，零后端）"
lf = fit(d, label, f(21, True), 1000)
d.text((802, 30), label, font=lf, fill=ORANGE, anchor="mm")

# ---------------- 图例 ----------------
d.line([(40, 866), (100, 866)], fill=MUTED, width=4)
d.text((112, 866), "已实现 / 推荐路径", font=f(17), fill=MUTED, anchor="lm")
d.line([(330, 866), (390, 866)], fill=ORANGE, width=3)
d.text((402, 866), "可选 / 当前直连路径", font=f(17), fill=ORANGE, anchor="lm")

img.save("fig_arch.png", dpi=(220, 220))
print("saved fig_arch.png", img.size)
