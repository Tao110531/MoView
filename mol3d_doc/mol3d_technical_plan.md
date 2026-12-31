---
tag: 专业导论实践大作业 · 技术方案
title: 输入分子式，生成三维分子模型
subtitle: 外接 API、前端工作与后端搭建
authors: 道霆轩 260995110 · 陶厉勇 260995122
date: 2026 年 12 月 3 日
version: v1.0
---

## 一、结论速览

这套演示的最小闭环只有三步：把用户输入变成 PubChem 的 CID，把 CID 换成三维 SDF，把 SDF 交给 3Dmol.js 渲染。因此外接 API 的主干只有 PubChem 一个；3Dmol.js 是前端渲染库，不算网络 API；DeepSeek 属于可选增强，不影响主流程。

<!-- widths: 3.0, 7.4, 5.4 -->
| 问题 | 结论 | 当前状态 |
|---|---|---|
| 外接 API 要哪些 | **PubChem PUG REST 必需**，用到 5 个端点；**3Dmol.js 渲染库必需**；NCI Cactus、DeepSeek、OPSIN、jsDelivr 均为可选 | 演示已直连 PubChem，并内置 20 个分子的离线库 |
| 前端工作是什么 | 查询入口、候选列表、三维视图、样式与对比、显隐氢、错误与离线兜底 | 单文件 `index.html` 已实现，1165 行，零构建 |
| 后端搭建是什么 | 渲染并不需要后端；后端用于缓存、限流、密钥保护、统一降级与静态托管。FastAPI + httpx + SQLite 约 300 行 | 尚未搭建；本文给出目录、接口与可运行的核心代码 |

> **一句话方案**：前端是主战场，PubChem 是数据源，后端是工程化外壳。先用纯前端把演示跑通，再按课程要求补一层薄后端，最后用可选的 DeepSeek 增强"自然语言输入"和"分子讲解"。

需要说明两个容易误导观众的事实。第一，PubChem 提供的三维坐标是**计算构象**，不是实验测得的晶体结构；第二，**并非所有化合物都有三维记录**，例如环孢素（CID 5284373）只有二维。这两点已经写进演示页面的脚注，报告里也应如实标注。

## 二、需求与总体架构

### 2.1 输入、输出与边界

输入支持三类：分子式（`C6H12O6`）、化合物名称（`阿司匹林`、`aspirin`）、自然语言（"葡萄糖长什么样"）。输出是一组候选结构，以及一个可旋转、可缩放、可换渲染样式的三维模型；同分异构体可以并排对比。

明确不做的部分：分子编辑与建模、能量计算与构象优化、分子对接、晶体结构检索、SMILES 绘图。这些属于计算化学工具的范围，超出两周实践作业的边界；其中 SMILES 输入可以低成本扩展，留作后续。

### 2.2 两条技术路线

**路线 A（当前实现，纯前端）**：浏览器直接请求 PubChem PUG REST，拿到 SDF 后由本地 `vendor/3Dmol-min.js` 渲染。PubChem 的响应带 `Access-Control-Allow-Origin`，简单的 GET 请求不触发预检，因此不需要代理；断网时切换到内置的 20 个分子。

**路线 B（课程增强，前后端分离）**：前端只请求自己的 `/api`，由 FastAPI 统一访问 PubChem、做缓存与限流、保管 DeepSeek 的 key，并托管静态页面。

路线 A 已经能完成演示，路线 B 不是渲染的前提。建议采用 B 的理由有四个：课程要求体现"后端搭建"；缓存能把重复查询从秒级降到毫秒级；限流与统一错误处理让演示更稳；DeepSeek 的密钥只能放在后端。

<!-- widths: 2.8, 6.5, 6.5 -->
| 维度 | 路线 A：纯前端 | 路线 B：前端 + 薄后端 |
|---|---|---|
| 部署 | 双击 HTML 或任意静态服务器 | Python 进程 + 静态目录 |
| 首屏 | 内置库即刻出图 | 同左，另可预热缓存 |
| 上游限流 | 每个观众各自请求，无法统一控制 | 后端统一 ≤5 次/秒 |
| 密钥 | 不能放 DeepSeek key | key 留在服务端环境变量 |
| 断网 | 依赖内置 20 个分子 | 内置库 + 服务端缓存 |
| 可观测 | 只有浏览器控制台 | 访问日志、命中率、错误率 |
| 工作量 | 已投入约 7 人天 | 另加约 5 人天 |

### 2.3 系统架构

![图 1 系统架构：前端已实现，后端为可选增强；橙色虚线为当前"浏览器直连 PubChem"的路径](fig_arch.png)

读图时看三条线。实线是推荐形态：浏览器把查询交给 FastAPI，后端再访问 PubChem，回程把 SDF 交给 3Dmol.js。橙色虚线是当前形态：浏览器直接访问 PubChem，省掉后端。右侧是外部服务，PubChem 必需，其余按需接入。

## 三、外接 API 清单

### 3.1 总表

<!-- widths: 2.9, 2.5, 4.4, 2.3, 1.3, 2.4 -->
| API 或库 | 用途 | 端点 | 鉴权与限额 | 必需性 | 失败时的降级 |
|---|---|---|---|---|---|
| PubChem PUG REST | 名称/分子式转 CID、属性、三维 SDF、二维图 | `https://pubchem.ncbi.nlm.nih.gov/rest/pug` | 无 key；官方建议 ≤5 次/秒 | **必需** | 内置离线库；三维缺失时改二维 |
| 3Dmol.js | 在 Canvas 上渲染 SDF | 本地 `vendor/3Dmol-min.js` | 无 | **必需** | 回退 jsDelivr CDN；再失败给文字提示 |
| NCI Cactus | PubChem 无三维时的结构兜底 | `https://cactus.nci.nih.gov/chemical/structure` | 无 key；保守 ≤1 次/秒 | 可选 | 跳过，提示只有二维 |
| DeepSeek API | 自然语言转查询、分子讲解 | `https://api.deepseek.com/chat/completions` | API key；按 token 计费 | 可选 | 本地规则解析 + 固定模板 |
| OPSIN | IUPAC 名称转结构 | `https://opsin.ch.cam.ac.uk/opsin/{name}.json` | 无 | 可选 | 跳过 |
| jsDelivr | 3Dmol.js 的 CDN 备份 | `https://cdn.jsdelivr.net/npm/3dmol@2.5.3/build/3Dmol-min.js` | 无 | 可选 | 本地 vendor 优先 |

不建议引入的类型：ChemSpider 一类需要申请 key 的商业数据库，会把配置成本转嫁给演示；直接嵌入 PubChem 官方 Viewer 的 iframe，看似省事，但无法控制样式、对比和错误提示；通用大模型直接"画分子"，输出的坐标不可信，不能作为结构数据。

### 3.2 PubChem 的五个端点

<!-- widths: 2.4, 6.4, 3.6, 3.4 -->
| 用途 | 请求 | 关键返回 | 备注 |
|---|---|---|---|
| 名称转 CID | `/compound/name/{name}/cids/JSON` | `IdentifierList.CID` | 名称需 URL 编码；中文名命中率低 |
| 分子式转 CID | `/compound/fastformula/{formula}/cids/JSON` | `IdentifierList.CID` | 不认时回退 `/formula/{formula}/cids/JSON` |
| 批量取属性 | `/compound/cid/{cids}/property/{props}/JSON` | `PropertyTable（JSON）` | `cids` 逗号分隔；`props` 如 `Title,MW` |
| 取三维 SDF | `/compound/cid/{cid}/record/SDF?record_type=3d` | SDF 文本 | 无三维时返回 404 文本，不是 JSON |
| 取二维缩略图 | `/compound/cid/{cid}/PNG?record_type=2d&image_size=240x240` | PNG | 直接作为 `<img>` 的 src |
| 自动补全（可选） | `/rest/autocomplete/compound/{prefix}/JSON` | `dictionary_terms（数组）` | 可做输入联想 |

完整域名是 `https://pubchem.ncbi.nlm.nih.gov/rest/pug`。所有请求都是 GET，不需要密钥，也不需要签名。

### 3.3 三个实测踩过的坑

第一，**分子式直接查会返回上千条**。`C6H12O6` 不加限制时会返回全部同分异构体，页面一次渲染上千张卡片会卡死。演示的做法是先取 CID 列表，把内置的 20 个 CID 排到前面，再截断到 24 个；后端版本则直接加 `?MaxRecords=24`。

第二，**SMILES 的返回键名和请求字段名不一致**。请求 `CanonicalSMILES` 或 `IsomericSMILES` 时，响应里的键是 `SMILES` 与 `ConnectivitySMILES`，按请求名取值会得到 `undefined`。需要 SMILES 时建议单独请求并在代码里做字段映射。

第三，**无三维记录返回的是 404 文本**。响应体形如 `Status: 404`、`Code: PUGREST.NotFound`、`Message: No records found for the given CID(s)`，不是 JSON。前端如果统一走 `res.json()` 会抛解析错误，必须先判断状态码，再按文本处理。

另外两个小问题：`fastformula` 对含水合物、带括号的写法支持有限，需要回退到 `formula`；用户输入的小写元素（`c6h12o6`）要先规范化成 `C6H12O6`，否则直接 404。

### 3.4 3Dmol.js 的关键接口

<!-- widths: 3.6, 12.2 -->
| 能力 | 调用 |
|---|---|
| 创建视图 | `$3Dmol.createViewer(el, { backgroundColor: '#08101d', antialias: true })` |
| 载入结构 | `viewer.addModel(sdf, 'sdf')` |
| 设置样式 | `viewer.setStyle({}, { stick: { radius: 0.14 }, sphere: { scale: 0.30 } })` |
| 自适应与渲染 | `viewer.zoomTo()` 后 `viewer.render()` |
| 自动旋转 | `viewer.spin('y', 0.9)`，关闭用 `viewer.spin(false)` |
| 尺寸同步 | 容器变化后必须 `viewer.resize()` |
| 导出图片 | `viewer.pngURI()`，可直接做"保存截图" |
| 交互扩展 | `viewer.setClickable({}, true, cb)`、`viewer.addLabel()` |

演示内置的是 2.5.3 版（524 KB），npm 上已有 2.5.5，升级只需替换 vendor 文件。注意三点：容器必须有非零宽高，否则画布是空白；`resize()` 要在布局稳定后调用，演示用 `setTimeout(..., 30)` 等一帧；浏览器禁用 WebGL 时要给静态图或文字提示，不能只留黑屏。

### 3.5 可选 API 的定位

**NCI Cactus** 适合做三维兜底。实测 `GET /chemical/structure/aspirin/sdf?get3d=true` 能返回含氢的 21 原子三维 SDF。它是老服务，`get3d` 不是正式文档参数，也没有 SLA，只应作为"PubChem 没有三维时再试一次"的备胎，调用间隔控制在 1 秒以上。

**DeepSeek** 用于两件事：把"葡萄糖长什么样"解析成结构化查询；为选中的分子生成三句话讲解。接口与 OpenAI 兼容，`base_url` 是 `https://api.deepseek.com`，当前可用 `deepseek-flash` 模型（以官方文档为准），必须由后端调用。

**OPSIN** 补的是 IUPAC 名称解析，PubChem 的名称库对系统命名覆盖不全时可以用它先转成结构，再走后续流程。**jsDelivr** 只是 3Dmol.js 的 CDN 备份，演示已经在 vendor 加载失败时自动回退。

### 3.6 限流、重试与礼貌使用

PubChem 官方建议单个客户端不超过每秒 5 次请求。纯前端演示是用户手动点击，天然低于限流；后端则用信号量 4 加 200 毫秒间隔，把峰值压在限流以下。失败重试采用指数退避（0.5 秒、1 秒、2 秒），最多两次，只对 429 和 5xx 重试，404 不重试。

缓存比限流更有效：同一个 CID 的 SDF 不应重复请求。演示把 SDF 挂在候选对象上，第二次点击直接复用；后端则按 `cid + record_type` 缓存 30 天。

### 3.7 错误到提示的映射

<!-- widths: 4.0, 5.8, 6.0 -->
| 上游情况 | 用户看到的提示 | 处理 |
|---|---|---|
| 404 `PUGREST.NotFound` | 没有匹配的结构，请检查分子式写法 | 清空列表，保留示例入口 |
| 三维记录 404 | 该结构没有三维构象，可以换候选或看二维图 | 显示二维缩略图 |
| 请求超时（9 秒） | 网络较慢或不可用，已切换到内置分子库 | 按分子式或中文名匹配本地库 |
| 429 或 503 | 请求过于频繁，请稍后重试 | 退避重试两次后提示 |
| JSON 解析失败 | 数据格式异常，请重试 | 记录日志，提示重试 |
| WebGL 不可用 | 当前浏览器不支持三维渲染 | 展示静态图片或文字说明 |

## 四、前端工作

### 4.1 页面结构

页面是一个零构建的单页应用，从上到下四块：顶栏（品牌与数据源状态）、Hero（标题、搜索框、五个示例 chip）、工作区（左侧候选列表，右侧三维视图）、页脚免责声明。

左侧卡片包含二维缩略图、中文名或英文名、分子式、分子量、CID。右侧视图区包含标题与元信息、工具栏、舞台和图例；工具栏有五个控件：球棍/空间填充/线框、自动旋转、显示氢、对比、重置视角。舞台支持拖动旋转、滚轮缩放、右键平移，并针对 1000 像素以下宽度切换为单列布局。

### 4.2 代码组织

<!-- widths: 2.6, 3.4, 6.4, 3.4 -->
| 模块 | 位置（截至 2026-12-03） | 职责 | 关键函数 |
|---|---|---|---|
| 常量与状态 | `index.html:461-493` | 端点、上限、超时、颜色、渲染预设、全局状态 | `PUG`、`MAX_CANDIDATES`、`state` |
| 工具 | `index.html:503-527` | 提示、遮罩、超时、JSON 请求 | `toast`、`withTimeout`、`api` |
| 输入解析 | `index.html:541-564` | 分子式规范化、判定、自然语言抽取 | `normalizeFormula`、`parseNatural` |
| 离线库 | `index.html:566-586` | 按 CID 或分子式取内置分子 | `zhNameOf`、`fallbackSdfOf` |
| SDF 处理 | `index.html:588-624` | 去氢并重排键索引 | `stripHydrogen` |
| 三维渲染 | `index.html:626-658` | 建视图、载入、换样式、旋转 | `ensureViewer`、`drawMolecule` |
| 数据获取 | `index.html:660-726` | 查 CID、取属性、排序、切离线 | `searchFormula`、`fetchProperties`、`prioritize` |
| 列表渲染 | `index.html:728-778` | 卡片、缩略图、空态 | `renderCards`、`thumbUrl` |
| 选择与对比 | `index.html:780-929` | 选中、双视图、对比开关 | `selectIndex`、`showPrimary`、`toggleCompare` |
| 查询流程 | `index.html:931-1058` | 分流、公式查询、名称查询 | `handleQuery`、`runFormulaQuery`、`runNameQuery` |
| 事件与初始化 | `index.html:1060-1162` | 绑定、示例、默认分子 | `bindEvents`、`buildChips`、`init` |

单文件的好处是部署简单、答辩时讲得清；代价是文件偏长。如果继续迭代，建议拆成 `api.js`、`viewer.js`、`ui.js` 三个 ES Module，`index.html` 只保留结构。

### 4.3 状态与状态机

<!-- widths: 2.8, 6.0, 7.0 -->
| 状态字段 | 含义 | 变化点 |
|---|---|---|
| `candidates` | 当前候选数组 | 查询成功、切换离线 |
| `selected` | 主视图分子 | 点击卡片、首次查询 |
| `compare` | 对比视图分子 | 对比模式下第二次点击或下拉选择 |
| `style` | 渲染样式 | 工具栏切换 |
| `spin` | 是否自动旋转 | 工具栏切换 |
| `showH` | 是否显示氢 | 工具栏切换 |
| `compareOn` | 对比模式开关 | 对比按钮 |
| `offline` | 是否已降级 | 网络失败 |
| `busy` | 是否请求中 | 查询开始与结束 |

对应的隐式状态机是：空闲 → 查询中（遮罩、按钮禁用）→ 就绪（出图）或失败（错误提示、离线库）。`busy` 的作用是防重复提交，避免用户连点回车造成并发请求。

### 4.4 五个关键实现

**查询分流**：先判断输入是否像分子式，是则规范化后走公式查询；否则尝试从自然语言里抽公式；都不成立才按名称查。名称查不到、但文本里含公式时，再退回公式查询，形成两级兜底。

**候选排序**：把内置的 20 个 CID 提前，保证演示时点开就有图；其余按 PubChem 返回顺序排列。这个设计让"首屏即刻可见"和"结构完整"同时成立。

**SDF 复用**：候选对象上挂 `sdf` 字段，第一次点击时写入，后续点击、对比视图都直接复用，避免同一分子重复请求。

**去氢**：`stripHydrogen` 不只是删掉氢原子行，还要重建原子序号映射、过滤含氢的键、改写 V2000 的 counts 行。少做一步，3Dmol 就会报解析错误或画出错误的键。

**双视图**：对比视图的 viewer 懒创建，切换时先改布局再 `resize`；关闭对比时销毁动态插入的下拉框，避免重复建设。

### 4.5 兜底与异常

超时用 `Promise.race` 控制在 9 秒；网络失败按分子式或中文名匹配内置库，并把顶栏状态改成"离线：内置分子库"；三维记录缺失时提示换候选或看二维图；3Dmol 加载失败先回退 CDN，再失败则显示"渲染库未加载"的明确提示，而不是空白画布。

### 4.6 工作量估算

<!-- widths: 5.6, 2.0, 8.2 -->
| 任务 | 人天 | 说明 |
|---|---|---|
| 页面骨架与视觉 | 1.5 | 布局、配色、响应式、图例 |
| 查询与候选列表 | 1.0 | 三类输入、CID、属性、卡片 |
| 三维渲染与样式 | 1.5 | 建视图、三种样式、旋转、去氢 |
| 对比模式 | 1.0 | 双视图、下拉选择、resize |
| 兜底与错误 | 1.0 | 超时、离线库、404、CDN 回退 |
| 联调与验收 | 1.0 | 用例、演示彩排 |
| **合计** | **7.0** | 两人并行约 3.5 天 |

### 4.7 可以继续做的体验项

按性价比排序：截图导出（`pngURI` 已有，接一个下载按钮即可）、URL 参数分享（如 q=C6H12O6）、键盘快捷键（回车查询、空格暂停旋转）、搜索历史、元素标签与高亮、SMILES 输入。这些都不影响主流程，放在答辩之后做。

## 五、后端搭建

### 5.1 定位与边界

后端不是渲染的必要条件，纯前端已经能跑。它解决的是工程问题：课程要求、缓存、限流、密钥、统一错误。因此后端要"薄"，只做代理、缓存和编排，不重复前端已经做好的排序与交互逻辑。

### 5.2 技术选型

<!-- widths: 4.0, 5.2, 3.6, 3.0 -->
| 方案 | 优点 | 缺点 | 结论 |
|---|---|---|---|
| FastAPI + httpx + SQLite | 异步、自动生成接口文档、类型校验、依赖少 | 需要 Python 环境 | **推荐** |
| Flask + requests | 上手最简单 | 同步阻塞，并发差 | 备选 |
| Node.js + Express | 与前端同语言 | 需额外 Node 环境与依赖 | 不必要 |

### 5.3 目录结构

```text
mol3d/
  index.html              前端页面
  data/molecules.js       离线分子库
  vendor/3Dmol-min.js     渲染库
  server/
    main.py               路由、缓存、上游请求
    cache.db              SQLite，运行时生成
  requirements.txt
```

### 5.4 接口设计

<!-- widths: 4.0, 4.2, 4.2, 3.4 -->
| 方法与路径 | 入参 | 返回 | 说明 |
|---|---|---|---|
| `GET /api/health` | 无 | `{ok, upstream}` | 演示前自检 |
| `GET /api/resolve` | `q`、`limit` | 候选 JSON | 名称或分子式统一入口 |
| `GET /api/molecule/{cid}/sdf` | `record=3d` 或 `2d` | SDF 文本 | 命中缓存直接返回 |
| `GET /api/molecule/{cid}/thumb` | 无 | PNG | 代理二维缩略图，可选 |
| `POST /api/explain` | `{cid}` | `{text, cached}` | 可选，接 DeepSeek |

### 5.5 核心代码

下面这段代码覆盖了主链路：查询、属性、三维 SDF、SQLite 缓存、并发限流。静态托管在路由注册之后用 `StaticFiles` 挂载即可，这里从略。

```python
# server/main.py
import asyncio, json, os, sqlite3, time
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import Response

PUG = "https://pubchem.ncbi.nlm.nih.gov/rest/pug"
DB = os.path.join(os.path.dirname(__file__), "cache.db")
TTL = {"resolve": 86400, "sdf": 2592000, "props": 604800}


def conn():
    c = sqlite3.connect(DB)
    c.execute("CREATE TABLE IF NOT EXISTS cache("
              "key TEXT PRIMARY KEY, body BLOB, ctype TEXT, ts INTEGER)")
    return c


def cache_get(key):
    with conn() as c:
        row = c.execute("SELECT body, ctype, ts FROM cache WHERE key=?", (key,)).fetchone()
    if row and time.time() - row[2] < TTL.get(key.split(":")[0], 86400):
        return row[0], row[1]
    return None


def cache_put(key, body, ctype):
    with conn() as c:
        c.execute("INSERT OR REPLACE INTO cache VALUES (?,?,?,?)",
                  (key, body, ctype, int(time.time())))


@asynccontextmanager
async def lifespan(app):
    app.state.http = httpx.AsyncClient(
        timeout=8, headers={"User-Agent": "mol3d-course/1.0"})
    app.state.slot = asyncio.Semaphore(4)      # 配合 0.2s 间隔，峰值 ≤5 次/秒
    yield
    await app.state.http.aclose()


app = FastAPI(lifespan=lifespan, title="Mol3D API")


async def pug(path):
    async with app.state.slot:
        r = await app.state.http.get(PUG + path)
        await asyncio.sleep(0.2)
    return r


@app.get("/api/health")
async def health():
    return {"ok": True, "upstream": "pubchem"}


@app.get("/api/resolve")
async def resolve(q: str = Query(..., min_length=1), limit: int = 24):
    key = f"resolve:{q.lower()}:{limit}"
    hit = cache_get(key)
    if hit:
        return Response(hit[0], media_type="application/json")

    r = await pug(f"/compound/fastformula/{q}/cids/JSON?MaxRecords={limit}")
    if r.status_code == 404:
        raise HTTPException(404, "没有匹配的结构")
    cids = (r.json().get("IdentifierList") or {}).get("CID") or []
    if not cids:
        raise HTTPException(404, "没有匹配的结构")

    ids = ",".join(map(str, cids))
    r2 = await pug(f"/compound/cid/{ids}/property/"
                   "Title,MolecularFormula,MolecularWeight,IUPACName/JSON")
    props = (r2.json().get("PropertyTable") or {}).get("Properties") or []
    out = [{
        "cid": p["CID"],
        "name": p.get("Title", ""),
        "formula": p.get("MolecularFormula", ""),
        "mw": p.get("MolecularWeight"),
        "iupac": p.get("IUPACName", ""),
        "sdf_url": f"/api/molecule/{p['CID']}/sdf",
    } for p in props]

    body = json.dumps({"query": q, "total": len(cids),
                       "candidates": out}).encode()
    cache_put(key, body, "application/json")
    return Response(body, media_type="application/json")


@app.get("/api/molecule/{cid}/sdf")
async def sdf(cid: int, record: str = "3d"):
    key = f"sdf:{cid}:{record}"
    hit = cache_get(key)
    if hit:
        return Response(hit[0], media_type="chemical/x-mdl-sdfile")

    r = await pug(f"/compound/cid/{cid}/record/SDF?record_type={record}")
    if r.status_code == 404:
        raise HTTPException(404, "该 CID 没有对应的三维记录")

    cache_put(key, r.content, "chemical/x-mdl-sdfile")
    return Response(r.content, media_type="chemical/x-mdl-sdfile")
```

这段代码有三处刻意简化，落地时要补：分子式与名称的分流（示例只演示了 `fastformula`）、429 的指数退避、以及 `StaticFiles` 的挂载顺序。Cactus 兜底需要化合物的名称，建议在 `/api/resolve` 返回里带上 `name`，SDF 接口加一个可选 `name` 参数。

### 5.6 缓存与限流

<!-- widths: 4.4, 3.2, 2.0, 6.2 -->
| 缓存键 | 内容 | TTL | 说明 |
|---|---|---|---|
| `resolve:{查询}:{limit}` | 候选 JSON | 1 天 | 覆盖重复查询 |
| `props:{cids}` | 属性表 | 7 天 | 可选，收益中等 |
| `sdf:{cid}:3d` | SDF 文本 | 30 天 | 收益最大，结构极少变 |
| `thumb:{cid}` | PNG | 30 天 | 可选，省流量 |

体积不是问题：一个 SDF 通常 1 到 8 KB，一千个分子约 10 MB，SQLite 单文件足够。真正要控制的是上游请求数，缓存命中率比数据库选型重要得多。

### 5.7 部署

```text
python -m venv .venv
.venv\Scripts\activate
pip install fastapi uvicorn httpx
uvicorn server.main:app --host 127.0.0.1 --port 8000
```

浏览器打开 `http://127.0.0.1:8000` 即可；接口文档在 `/docs`，答辩时可以直接展示。需要外网演示时加 `--host 0.0.0.0`，但要把 DeepSeek 的 key 放在环境变量 `DEEPSEEK_API_KEY` 里，不能写进代码或前端。可选的做法是补一个五行的 Dockerfile（`python:3.12-slim` + `pip install` + `uvicorn`），让部署不依赖本机环境。

### 5.8 后端工作量

<!-- widths: 5.6, 2.0, 8.2 -->
| 任务 | 人天 | 说明 |
|---|---|---|
| 路由与上游请求 | 1.0 | resolve、sdf、health |
| 缓存 | 1.0 | SQLite、TTL、命中率 |
| 限流与降级 | 1.0 | 信号量、退避、Cactus |
| AI 接口 | 1.0 | explain、key 管理 |
| 部署与联调 | 1.5 | 环境、静态托管、验收 |
| **合计** | **5.5** | 可与前端并行 |

### 5.9 前后端契约

```json
{
  "query": "C6H12O6",
  "total": 1203,
  "candidates": [
    {
      "cid": 5793,
      "name": "D-Glucose",
      "formula": "C6H12O6",
      "mw": 180.16,
      "iupac": "(2R,3S,4R,5R)-2,3,4,5,6-pentahydroxyhexanal",
      "sdf_url": "/api/molecule/5793/sdf"
    }
  ]
}
```

前端迁移成本很低：把 `PUG + path` 换成 `/api`，把 SDF 请求换成 `candidate.sdf_url`，其余渲染、对比、兜底逻辑不动。

## 六、AI 增强（可选）

### 6.1 两个落点

一是**输入理解**：把"葡萄糖长什么样""那个醒酒的药"转成 `{type, value}`，弥补关键词匹配的脆弱。二是**结果讲解**：为选中的分子生成三句话，讲结构特征、常见用途和一个记忆点，显示在视图下方。

### 6.2 提示词与返回格式

```text
system: 你是化学信息学助手。只输出 JSON，不要解释。
user: 把下面的问题转成查询，type 只能是 formula、name、smiles：
      "葡萄糖长什么样"
assistant: {"type":"name","value":"glucose"}
```

讲解接口要求模型返回 `{"summary": "...", "points": ["...", "..."], "disclaimer": "AI 生成，仅供参考"}`，并在前端固定展示 disclaimer。提示词里要明确"不确定就说不确定"，避免模型编造不存在的异构体。

### 6.3 成本、缓存与降级

单次讲解通常几百个 token，按官方价目表计费；用 `explain:{cid}` 缓存 30 天，重复展示不再计费。没有 key、超时 3 秒、返回格式不合法时，回退到本地模板："该分子式为 X，包含 N 个原子，常见于……"，模板只陈述可核对的事实。

### 6.4 学术诚信

页面标注"AI 生成，仅供参考"；报告写清楚用了哪个模型、什么提示词、如何校验；AI 输出不能替代 PubChem 的结构数据，也不能作为实验结论。这样既满足课程对"AI 使用证据"的要求，也不会把生成内容当成化学事实。

## 七、测试、验收与演示

### 7.1 功能用例

<!-- widths: 1.6, 6.0, 8.2 -->
| 编号 | 输入或操作 | 预期结果 |
|---|---|---|
| 1 | 查询 `C6H12O6` | 候选多于 1 个，首屏自动选中，可旋转缩放 |
| 2 | 查询 `C2H6O` | 乙醇与二甲醚两个候选，可并排对比 |
| 3 | 查询 `C4H10` | 正丁烷与异丁烷，三维结构明显不同 |
| 4 | 查询"阿司匹林" | 名称命中，出现单个确定结构 |
| 5 | 首次打开页面 | 默认展示咖啡因，自动旋转 |
| 6 | 查询 `C999` | 明确提示"没有匹配的结构"，不白屏 |
| 7 | 选择无三维的 CID（如 5284373） | 提示无三维记录，可看二维图 |
| 8 | 断网后刷新 | 内置库可用，顶栏显示离线 |
| 9 | 对比模式下切换样式与显隐氢 | 两个视图同步变化 |
| 10 | 拖动窗口改变宽度 | 画布自适应，移动端变单列 |

### 7.2 非功能指标

首屏使用本地库时应在 1 秒内出图；在线查询的目标是 P95 小于 3 秒；所有上游请求 9 秒超时；断网时可演示 20 个分子；控制台无报错；页面在 1366×768 与手机宽度下都不出现横向滚动。

### 7.3 两分钟演示脚本

1. 打开页面，说明默认的咖啡因来自内置库，拖动旋转，切换空间填充。
2. 输入 `C6H12O6`，指出"一个分子式对应上千个结构"，展示候选列表与并排对比。
3. 输入 `C2H6O`，对比乙醇与二甲醚，说明同分异构体的三维差异。
4. 关闭网络，刷新，展示离线库仍然可用。
5. 打开 `/docs`（若已搭后端），展示 `/api/resolve` 的返回与缓存命中。
6. 用一句话收尾：前端负责"看得见"，后端负责"稳得住"，AI 负责"听得懂"。

### 7.4 已知限制

三维坐标是 PubChem 的计算构象，不是实验结构；同分异构体按 PubChem 顺序展示，没有按能量排序；中文名只覆盖内置的 20 个；超大分子在低端设备上旋转会掉帧；Cactus 没有 SLA；PubChem 本身不承诺可用性。这些限制应写进报告，答辩时主动说明比被问出来更好。

## 八、进度、分工与风险

### 8.1 两周计划

<!-- widths: 2.8, 4.6, 4.6, 3.8 -->
| 时间 | 前端 | 后端 | 文档与里程碑 |
|---|---|---|---|
| 第 1–2 天 | 接口验证、页面骨架 | 环境与依赖 | 确定范围，冻结接口 |
| 第 3–5 天 | 查询、候选、三维渲染 | resolve 与 sdf 路由 | 前端可独立演示 |
| 第 6–7 天 | 对比、兜底、响应式 | 缓存与限流 | 第一轮验收 |
| 第 8–10 天 | 体验项、错误文案 | 降级、部署 | 前后端联调 |
| 第 11–12 天 | 用例回归 | AI 接口（可选） | 第二轮验收 |
| 第 13–14 天 | 演示彩排 | 部署复核 | 报告、截图、提交 |

### 8.2 分工建议

<!-- widths: 5.0, 5.0, 5.8 -->
| 模块 | 主责 | 配合 |
|---|---|---|
| 前端页面与交互 | 道霆轩 | 陶厉勇 |
| 数据与后端 | 陶厉勇 | 道霆轩 |
| 测试与文档 | 共同 | — |
| 演示与答辩 | 共同 | — |

分工按当前进度提出，可按两人的实际强项调整；原则是每人都有一个能独立讲清楚的模块。

### 8.3 风险与应对

<!-- widths: 4.8, 1.6, 2.0, 7.4 -->
| 风险 | 概率 | 影响 | 应对 |
|---|---|---|---|
| PubChem 不可达或限流 | 中 | 演示中断 | 离线库、服务端缓存、提前预热 |
| 部分分子没有三维 | 高 | 个别查询空白 | 二维降级与明确提示 |
| API 字段或行为变更 | 低 | 查询失败 | 后端适配层，集中改一处 |
| 时间不足 | 中 | 功能缩水 | 保演示主链路，砍 AI 与体验项 |
| 浏览器不支持 WebGL | 低 | 无法渲染 | 静态图兜底与提示 |

## 附录 A 参考资料

- PubChem PUG REST 文档：https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest
- PubChem 三维结构说明：https://pubchem.ncbi.nlm.nih.gov/docs/3d-structure-viewer
- 3Dmol.js 官网与文档：https://3dmol.org
- 3Dmol.js 源码：https://github.com/3dmol/3dmol.js
- NCI Cactus 结构服务：https://cactus.nci.nih.gov/chemical/structure_documentation
- DeepSeek API 文档：https://api-docs.deepseek.com
- OPSIN 名称解析：https://opsin.ch.cam.ac.uk
- FastAPI 文档：https://fastapi.tiangolo.com

## 附录 B 术语

<!-- widths: 3.4, 12.4 -->
| 术语 | 含义 |
|---|---|
| CID | PubChem 给每个化合物的唯一编号 |
| SDF | 结构数据文件格式，包含原子、键与三维坐标 |
| 同分异构体 | 分子式相同、连接方式或空间排列不同的结构 |
| 计算构象 | 由算法生成的三维坐标，不是实验测定 |
| PUG REST | PubChem 提供的 HTTP 查询接口 |
| CORS | 浏览器跨域访问的许可机制 |

## 附录 C 工作区文件清单

<!-- widths: 5.4, 7.4, 3.0 -->
| 文件 | 作用 | 规模 |
|---|---|---|
| `mol3d/index.html` | 单页前端，含全部交互与兜底 | 1165 行，约 40 KB |
| `mol3d/data/molecules.js` | 离线分子库，15 个分子式、20 个分子 | 约 32 KB |
| `mol3d/vendor/3Dmol-min.js` | 三维渲染库 2.5.3 | 约 524 KB |
| `mol3d/tools/fetch_assets.mjs` | 从 PubChem 抓取并精简 SDF，生成离线库 | 约 5 KB |
| `mol3d/tools/validate.mjs` | 静态校验脚本语法、DOM 引用、SDF 完整性 | 约 4.5 KB |
| `mol3d_doc/build_docx.py` | 本文档的排版脚本 | 约 300 行 |

