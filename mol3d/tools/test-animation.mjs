// 方程式变形动画回归测试：不启动浏览器，直接取 index.html 里的实际渲染函数，
// 在最小 DOM 桩上逐帧检查（0–100% 每 0.1% 一帧）键是否始终连着原子。
// 运行：node tools/test-animation.mjs
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, 'index.html'))) throw new Error('找不到 index.html，请在 mol3d 项目内运行');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const reactionsSource = readFileSync(join(root, 'data', 'reactions.js'), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('index.html 中找不到函数 ' + name);
  let depth = 0;
  let quote = '';
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    const c = source[i], next = source[i + 1];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === '/' && next === '/') { const nl = source.indexOf('\n', i); if (nl < 0) break; i = nl; continue; }
    if (c === '/' && next === '*') { const end = source.indexOf('*/', i + 2); if (end < 0) break; i = end + 1; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error('函数括号不配对：' + name);
}

function numericConstant(name) {
  const m = new RegExp('var\\s+' + name + '\\s*=\\s*([0-9.]+)').exec(html);
  if (!m) throw new Error('index.html 中找不到常量 ' + name);
  return Number(m[1]);
}

// 嵌入数据：不依赖全局 window。
const dataCtx = { window: {} };
vm.createContext(dataCtx);
vm.runInContext(reactionsSource, dataCtx, { filename: 'data/reactions.js' });
const REACTIONS = dataCtx.window.REACTIONS;

// 只抽动画渲染相关函数。eqEl 换成简单节点桩，避免引入整个页面和 3Dmol。
const ctx = {
  eqEl(name, attrs) {
    return {
      name, attrs: Object.assign({}, attrs || {}), children: [],
      appendChild(child) { this.children.push(child); return child; },
      setAttribute(k, v) { this.attrs[k] = String(v); }
    };
  }
};
vm.createContext(ctx);
const FADE_OUT = numericConstant('EQ_FADE_OUT_END');
const FADE_IN = numericConstant('EQ_FADE_IN_START');
ctx.EQ_FADE_OUT_END = FADE_OUT;
ctx.EQ_FADE_IN_START = FADE_IN;
ctx.eqView = { atoms: [], leftBonds: null, rightBonds: null, leftTags: null, rightTags: null, r: null };
const functionNames = ['eqClamp01', 'eqSmooth', 'eqEaseInOutCubic', 'eqBondGroup', 'paintReactionProgress',
  'eqPhaseAt', 'eqBondGlyph', 'eqBondSummary'];
vm.runInContext(functionNames.map(n => extractFunction(html, n)).join('\n') +
  '\nthis.__anim = { eqClamp01, eqSmooth, eqEaseInOutCubic, eqBondGroup, paintReactionProgress, eqPhaseAt, eqBondGlyph, eqBondSummary };', ctx, { filename: 'index.html#animation-functions' });
const anim = ctx.__anim;

function parseTranslate(node) {
  const m = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(node.attrs.transform || '');
  if (!m) throw new Error('无法解析原子 transform：' + node.attrs.transform);
  return [Number(m[1]), Number(m[2])];
}

function bondGroups(r) {
  const bonds = { left: anim.eqBondGroup(r, 'left'), right: anim.eqBondGroup(r, 'right') };
  return {
    left: { node: bonds.left, defs: r.bondsLeft, positions: r.leftAtoms.map(a => [a.x, a.y]), visible: 0, lines: 0 },
    right: { node: bonds.right, defs: r.bondsRight, positions: r.rightAtoms.map(a => [a.x, a.y]), visible: 0, lines: 0 }
  };
}

let checks = 0;
let visibleBondChecks = 0;
let maxAttachmentDrift = 0;
let worst = null;

for (const r of REACTIONS) {
  // 数据层自身的不变量。
  if (r.atoms.length !== r.leftAtoms.length) throw new Error(r.id + '：轨迹数不等于左侧原子数');
  const seen = new Set();
  r.atoms.forEach((a, i) => {
    if (!Number.isInteger(a.toIndex) || a.toIndex < 0 || a.toIndex >= r.rightAtoms.length) throw new Error(r.id + '：toIndex 无效');
    if (seen.has(a.toIndex)) throw new Error(r.id + '：toIndex 重复');
    seen.add(a.toIndex);
    const t = r.rightAtoms[a.toIndex];
    if (a.elem !== t.elem || a.to[0] !== t.x || a.to[1] !== t.y) throw new Error(r.id + '：原子 ' + i + ' 的 to 与右侧原子不一致');
    if (a.fromFormula !== r.leftAtoms[i].formula || a.toFormula !== t.formula) throw new Error(r.id + '：原子 ' + i + ' 的来源或去向分子标签不正确');
  });
  if (seen.size !== r.rightAtoms.length) throw new Error(r.id + '：右侧原子未被完全配对');

  const groups = bondGroups(r);
  const nodes = r.atoms.map(() => ({ attrs: { transform: '' }, setAttribute(k, v) { this.attrs[k] = v; } }));
  const leftBonds = { style: {} }, rightBonds = { style: {} }, leftTags = { style: {} }, rightTags = { style: {} };
  ctx.eqView = Object.assign(ctx.eqView, { atoms: nodes, leftBonds, rightBonds, leftTags, rightTags, r });

  for (let step = 0; step <= 1000; step++) {
    const p = step / 1000;
    anim.paintReactionProgress(p);
    checks++;
    const pos = nodes.map(parseTranslate);

    // 阶段边界与坐标：淡出段、淡入段原子绝不能动；中间段只做从 from 到 to 的位移。
    const move = anim.eqClamp01((p - FADE_OUT) / (FADE_IN - FADE_OUT));
    const t = anim.eqEaseInOutCubic(move);
    let maxPosErr = 0;
    r.atoms.forEach((a, i) => {
      const ex = a.from[0] + (a.to[0] - a.from[0]) * t;
      const ey = a.from[1] + (a.to[1] - a.from[1]) * t;
      maxPosErr = Math.max(maxPosErr, Math.hypot(pos[i][0] - ex, pos[i][1] - ey));
    });
    if (maxPosErr > 0.011) throw new Error(`${r.id} @${p}: 原子位置偏离预期 ${maxPosErr.toFixed(3)}px`);
    if (p <= FADE_OUT) for (let i = 0; i < nodes.length; i++) {
      if (parseTranslate(nodes[i])[0] !== r.atoms[i].from[0] || parseTranslate(nodes[i])[1] !== r.atoms[i].from[1]) throw new Error(`${r.id} @${p}: 旧键淡出时原子不应离开起点`);
    }
    if (p >= FADE_IN) for (let i = 0; i < nodes.length; i++) {
      if (parseTranslate(nodes[i])[0] !== r.atoms[i].to[0] || parseTranslate(nodes[i])[1] !== r.atoms[i].to[1]) throw new Error(`${r.id} @${p}: 新键淡入时原子应已到终点`);
    }

    // 透明度：旧键只在前段可见，新键只在后段可见；中间段任意帧都不应有悬空的键。
    const smooth = anim.eqSmooth;
    const early = 1 - smooth(p / FADE_OUT);
    const late = smooth((p - FADE_IN) / (1 - FADE_IN));
    const opL = Number(leftBonds.style.opacity), opR = Number(rightBonds.style.opacity);
    if (Math.abs(opL - early) > 0.0011 || Math.abs(opR - late) > 0.0011) throw new Error(`${r.id} @${p}: 透明度不符合三段式`);
    if (leftTags.style.opacity !== leftBonds.style.opacity || rightTags.style.opacity !== rightBonds.style.opacity) throw new Error(`${r.id} @${p}: 标签与键不同步`);
    if (p >= FADE_OUT && p <= FADE_IN && (opL > 1e-9 || opR > 1e-9)) throw new Error(`${r.id} @${p}: 原子迁移中仍有可见的键`);

    // 当前帧各右侧原子编号所在位置（配对后的原子可能从任意左侧位置飞到该编号）。
    const cur = { left: pos, right: [] };
    r.atoms.forEach((a, i) => { cur.right[a.toIndex] = pos[i]; });

    for (const side of ['left', 'right']) {
      const g = groups[side];
      const op = side === 'left' ? opL : opR;
      if (op <= 0.001) continue;
      const wantedLines = g.defs.reduce((s, b) => s + b.order, 0);
      if (g.node.children.length !== wantedLines) throw new Error(r.id + '：' + side + ' 键线条数不符');
      g.visible++;
      let li = 0;
      for (const b of g.defs) {
        const count = b.order;
        const lines = g.node.children.slice(li, li + count);
        li += count;
        // 多条平行线的偏移关于键轴对称，所以平均端点应等于两端原子中心；
        // 单手键就是线段中点等于两端原子中心的中点。
        let sx1 = 0, sy1 = 0, sx2 = 0, sy2 = 0;
        for (const line of lines) {
          sx1 += Number(line.attrs.x1); sy1 += Number(line.attrs.y1);
          sx2 += Number(line.attrs.x2); sy2 += Number(line.attrs.y2);
        }
        const mx1 = sx1 / count, my1 = sy1 / count, mx2 = sx2 / count, my2 = sy2 / count;
        const pa = cur[side][b.a], pc = cur[side][b.b];
        const errs = [Math.abs(mx1 - pa[0]), Math.abs(my1 - pa[1]), Math.abs(mx2 - pc[0]), Math.abs(my2 - pc[1])];
        const err = Math.max(...errs);
        if (err > maxAttachmentDrift) { maxAttachmentDrift = err; worst = `${r.id}/${side}/${b.a}-${b.b} @${p}`; }
        if (err > 0.011) throw new Error(`${r.id} @${p}: ${side} 键 ${b.a}-${b.b} 与原子脱开 ${err.toFixed(2)}px（不透明度 ${op.toFixed(3)}）`);
        visibleBondChecks++;
      }
    }
  }
  // 静态端点的正确性：在“生成物”一帧，右键画的必须就是右侧原子表定义的连接。
  anim.paintReactionProgress(1);
  const toPos = nodes.map(parseTranslate);
  const curRight = [];
  r.atoms.forEach((a, i) => { curRight[a.toIndex] = toPos[i]; });
  r.rightAtoms.forEach((a, j) => {
    if (curRight[j][0] !== a.x || curRight[j][1] !== a.y) throw new Error(r.id + '：生成物第 ' + j + ' 号原子终点不对');
  });
  console.log(`ok  ${r.title.padEnd(12)} ${r.id.padEnd(22)} 1001 帧 · 旧键/新键/标签三段式 · 可见帧键端点全部贴合 · 保留旧连接 ${r.pairing.keptBonds}/${r.bondsLeft.length}`);
}

if (!Number.isFinite(maxAttachmentDrift) || maxAttachmentDrift > 0.011) throw new Error('端点最大误差异常：' + maxAttachmentDrift);

// 交互辅助纯函数：阶段指示与“原子去向”条上的图示连接摘要。
for (const [p, expected] of [[0, 0], [0.1, 0], [0.2199, 0], [FADE_OUT, 1], [0.5, 1], [0.7799, 1], [FADE_IN, 2], [0.95, 2], [1, 2]]) {
  if (anim.eqPhaseAt(p) !== expected) throw new Error(`eqPhaseAt(${p}) 应为 ${expected}，实际 ${anim.eqPhaseAt(p)}`);
}
const byId = Object.fromEntries(REACTIONS.map(r => [r.id, r]));
const summary = (id, side, i) => anim.eqBondSummary(byId[id], side, i);
const findAtom = (id, side, formula, elem) => {
  const atoms = byId[id].atoms;
  if (side === 'left') {
    return atoms.findIndex(a => a.fromFormula === formula && a.elem === elem);
  }
  const a = atoms.find(a => a.toFormula === formula && a.elem === elem);
  return a ? a.toIndex : -1; // 右键键表使用生成物自己的原子编号。
};
const traceExpect = [
  ['methane-combustion', 'left', 0, 'C—H ×4'],
  ['methane-combustion', 'right', findAtom('methane-combustion', 'right', 'CO₂', 'C'), 'C=O ×2'],
  ['methane-combustion', 'right', findAtom('methane-combustion', 'right', 'H₂O', 'O'), 'O—H ×2'],
  ['methane-combustion', 'left', findAtom('methane-combustion', 'left', 'CH₄', 'H'), 'C—H ×1'],
  ['methane-combustion', 'right', findAtom('methane-combustion', 'right', 'H₂O', 'H'), 'O—H ×1'],
  ['ammonia-synthesis', 'right', findAtom('ammonia-synthesis', 'right', 'NH₃', 'N'), 'N—H ×3'],
  ['co-combustion', 'left', 0, 'C≡O ×1'],
  ['co-combustion', 'right', findAtom('co-combustion', 'right', 'CO₂', 'C'), 'C=O ×2'],
  ['methane-chlorination', 'left', 0, 'C—H ×4'],
  ['methane-chlorination', 'right', findAtom('methane-chlorination', 'right', 'CH₃Cl', 'C'), 'C—Cl ×1、C—H ×3']
];
for (const [id, side, i, expected] of traceExpect) {
  if (!byId[id]) throw new Error('缺少用于去向摘要回归的反应 ' + id);
  const actual = summary(id, side, i);
  if (actual !== expected) throw new Error(`${id}/${side}/${i} 的图示连接摘要应为 ${expected}，实际 ${actual}`);
}
const traceSample = byId['methane-combustion'].atoms[0];
if (traceSample.elem !== 'C' || traceSample.fromFormula !== 'CH₄' || traceSample.toFormula !== 'CO₂') throw new Error('甲烷燃烧的碳原子去向标签不正确');
console.log(`\n通过：${REACTIONS.length} 个反应 × 1001 帧 = ${checks} 帧；可见键端点检查 ${visibleBondChecks} 次；最大端点误差 ${maxAttachmentDrift.toFixed(3)}px${worst ? '（' + worst + '）' : ''}；失败 0 项。`);
console.log(`通过：三段式阶段边界 9 项、原子去向/图示连接摘要 ${traceExpect.length} 项。`);
