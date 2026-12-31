// 静态校验：内联脚本语法、DOM id 引用、内置 SDF 数据、方程式变形数据与配对轨迹
// 运行：node tools/validate.mjs

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL  ' + msg); };
const pass = (msg) => console.log('ok    ' + msg);

// ---------------------------------------------------------------- 1. 脚本语法
const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let m, idx = 0;
const inline = [];
while ((m = scriptRe.exec(html))) inline.push(m[1]);
console.log(`内联脚本块：${inline.length} 个`);

for (const src of inline) {
  if (!src.trim()) continue;
  idx++;
  try {
    new vm.Script(src, { filename: `inline-${idx}.js` });
    pass(`脚本块 ${idx} 语法正确（${src.length} 字符）`);
  } catch (e) {
    fail(`脚本块 ${idx} 语法错误：${e.message}`);
  }
}

// ---------------------------------------------------------------- 2. DOM id 引用
const declared = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((x) => x[1]));
const referenced = new Set([
  ...[...html.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((x) => x[1]),
  ...[...html.matchAll(/\$\('([^']+)'\)/g)].map((x) => x[1]),
]);
// 运行时动态创建的节点
const dynamic = new Set(['cmpSelect', 'cmpWrap']);
for (const id of referenced) {
  if (dynamic.has(id)) { pass(`动态节点 ${id}（运行时创建）`); continue; }
  if (declared.has(id)) pass(`id ${id} 已声明`);
  else fail(`id ${id} 被引用但页面中没有声明`);
}
for (const id of declared) {
  if (!referenced.has(id) && !/^(legend|chips)$/.test(id)) {
    // 仅提示，不判失败
  }
}

// ---------------------------------------------------------------- 3. 资源文件
for (const f of ['vendor/3Dmol-min.js', 'data/molecules.js', 'data/reactions.js']) {
  if (existsSync(join(root, f))) pass(`资源存在 ${f}（${readFileSync(join(root, f)).length} 字节）`);
  else fail(`资源缺失 ${f}`);
}

// ---------------------------------------------------------------- 4. SDF 数据
const dataSrc = readFileSync(join(root, 'data', 'molecules.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(dataSrc, sandbox);
const FB = sandbox.window.MOL_FALLBACK;

function hillFormula(atoms) {
  const count = {};
  for (const a of atoms) count[a] = (count[a] || 0) + 1;
  const keys = Object.keys(count);
  const out = [];
  const push = (el) => { if (count[el]) out.push(el + (count[el] > 1 ? count[el] : '')); };
  if (count.C) {
    push('C');
    push('H');
    keys.filter((k) => k !== 'C' && k !== 'H').sort().forEach(push);
  } else {
    keys.sort().forEach(push);
  }
  return out.join('');
}

let molecules = 0;
for (const [formula, list] of Object.entries(FB)) {
  for (const mol of list) {
    molecules++;
    const lines = mol.sdf.split('\n');
    const ci = lines.findIndex((l) => /V2000/.test(l));
    if (ci < 0) { fail(`${mol.zh} 缺少 counts 行`); continue; }
    const na = parseInt(lines[ci].slice(0, 3), 10);
    const nb = parseInt(lines[ci].slice(3, 6), 10);
    const atoms = [];
    let bad = false;
    for (let i = 0; i < na; i++) {
      const l = lines[ci + 1 + i];
      if (!l) { bad = true; break; }
      const sym = l.slice(31, 34).trim();
      const x = parseFloat(l.slice(0, 10));
      const y = parseFloat(l.slice(10, 20));
      const z = parseFloat(l.slice(20, 30));
      if (!sym || Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) bad = true;
      atoms.push(sym);
    }
    if (bad) { fail(`${mol.zh} 原子块列对齐异常`); continue; }
    for (let i = 0; i < nb; i++) {
      const l = lines[ci + 1 + na + i];
      const a = parseInt(l.slice(0, 3), 10);
      const b = parseInt(l.slice(3, 6), 10);
      if (!(a >= 1 && a <= na && b >= 1 && b <= na)) { fail(`${mol.zh} 键索引越界 ${a}-${b}`); bad = true; }
    }
    if (bad) continue;
    const real = hillFormula(atoms);
    if (real !== formula) fail(`${mol.zh} 分子式不符：键=${formula} 实际=${real}`);
    else pass(`${mol.zh.padEnd(6)} ${formula.padEnd(10)} 原子 ${na} 键 ${nb} 坐标与分子式一致`);
  }
}

// ---------------------------------------------------------------- 5. 方程式变形数据
console.log('\n方程式变形数据：');
let reactions = [];
if (existsSync(join(root, 'data', 'reactions.js'))) {
  try {
    vm.runInContext(readFileSync(join(root, 'data', 'reactions.js'), 'utf8'), sandbox, { filename: 'data/reactions.js' });
    reactions = sandbox.window.REACTIONS || [];
  } catch (e) {
    fail(`reactions.js 载入失败：${e.message}`);
  }
}
if (reactions.length !== 7) fail(`期望 7 个内置反应，实际 ${reactions.length}`);

const subMap = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
function parseFormulaSide(text) {
  const out = {};
  for (const raw of String(text).split('+')) {
    const part = raw.trim();
    if (!part) throw new Error('空的分式项');
    let i = 0, coefText = '';
    while (i < part.length && part[i] >= '0' && part[i] <= '9') coefText += part[i++];
    const coef = coefText ? parseInt(coefText, 10) : 1;
    let terms = 0;
    while (i < part.length) {
      if (part[i] === '↑' || part[i] === '↓') { i++; continue; }
      const m = /^[A-Z][a-z]?/.exec(part.slice(i));
      if (!m) throw new Error(`无法解析“${part}”第 ${i + 1} 个字符`);
      const el = m[0];
      i += el.length;
      let digits = '';
      while (i < part.length && ((part[i] >= '0' && part[i] <= '9') || subMap[part[i]])) {
        digits += subMap[part[i]] || part[i];
        i++;
      }
      const n = digits ? parseInt(digits, 10) : 1;
      out[el] = (out[el] || 0) + coef * n;
      terms++;
    }
    if (!terms) throw new Error(`“${part}”没有元素`);
  }
  return out;
}
function sameCounts(a, b) {
  const ka = Object.keys(a).filter(k => a[k]).sort();
  const kb = Object.keys(b).filter(k => b[k]).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}
function tally(atoms) {
  const out = {};
  for (const a of atoms) out[a.elem] = (out[a.elem] || 0) + 1;
  return out;
}

const reactionIds = new Set();
const palette = sandbox.window.REACTION_COLORS || {};
const textPalette = sandbox.window.REACTION_TEXT_COLORS || {};
const EQ_W = 1040, EQ_H = 420;
let validatedReactions = 0;
for (const r of reactions) {
  const issues = [];
  const title = r.title || r.id || '未命名反应';
  for (const k of ['id', 'title', 'category', 'reactantText', 'productText', 'arrowSymbol', 'condition', 'insight']) {
    if (typeof r[k] !== 'string' || !r[k].trim()) issues.push(`缺少字段 ${k}`);
  }
  if (reactionIds.has(r.id)) issues.push(`id 重复：${r.id}`);
  reactionIds.add(r.id);
  if (!['→', '⇌'].includes(r.arrowSymbol)) issues.push('arrowSymbol 只能是 → 或 ⇌');
  if (!Array.isArray(r.conditionLines) || !r.conditionLines.length) issues.push('缺少 conditionLines');
  if (r.equation !== r.reactantText + ' ' + r.arrowSymbol + ' ' + r.productText) issues.push('equation 与分式文本不一致');

  const left = Array.isArray(r.leftAtoms) ? r.leftAtoms : [];
  const right = Array.isArray(r.rightAtoms) ? r.rightAtoms : [];
  const atoms = Array.isArray(r.atoms) ? r.atoms : [];
  if (!atoms.length) issues.push('没有参与变形的原子');
  if (atoms.length !== r.atomCount) issues.push(`atomCount=${r.atomCount} 与实际 ${atoms.length} 不一致`);
  if (left.length !== atoms.length) issues.push('反应物原子数与变形原子数不一致');
  if (!sameCounts(tally(left), tally(right))) issues.push('左右两侧各元素原子数不守恒');
  if (!sameCounts(tally(atoms), tally(left))) issues.push('变形原子与反应物原子不一致');
  for (const a of atoms) {
    const okPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
    if (typeof a.elem !== 'string' || !palette[a.elem] || !textPalette[a.elem]) issues.push(`元素 ${a.elem} 缺少配色`);
    if (!(a.r > 0)) issues.push('原子半径必须为正数');
    if (typeof a.fromFormula !== 'string' || !a.fromFormula.trim()) issues.push(`原子 ${i + 1} 缺少反应物分子标签 fromFormula`);
    if (typeof a.toFormula !== 'string' || !a.toFormula.trim()) issues.push(`原子 ${i + 1} 缺少生成物分子标签 toFormula`);
    if (!okPoint(a.from) || !okPoint(a.to)) { issues.push(`原子 ${a.elem} 的起点或终点坐标无效`); continue; }
    for (const p of [a.from, a.to]) {
      if (p[0] - a.r < 0 || p[0] + a.r > EQ_W || p[1] - a.r < 0 || p[1] + a.r > EQ_H) issues.push(`原子 ${a.elem} 的圆心或半径超出 1040×420 舞台`);
    }
  }
  atoms.forEach((a, i) => {
    const la = left[i];
    if (!la || a.elem !== la.elem || Math.abs(a.from[0] - la.x) > 1e-9 || Math.abs(a.from[1] - la.y) > 1e-9) issues.push(`原子 ${i + 1} 的起点与反应物坐标不一致`);
    if (la && a.fromFormula !== la.formula) issues.push(`原子 ${i + 1} 的反应物分子标签与所属分子不一致`);
  });
  const checkBonds = (list, pool, label) => {
    if (!Array.isArray(list) || !list.length) { issues.push(`${label}没有化学键`); return; }
    const seen = new Set();
    for (const b of list) {
      if (!b || !Number.isInteger(b.a) || !Number.isInteger(b.b)) { issues.push(`${label}存在非整数索引`); continue; }
      if (b.a === b.b || b.a < 0 || b.b < 0 || b.a >= pool.length || b.b >= pool.length) issues.push(`${label}存在越界或自环的键`);
      const key = b.a < b.b ? b.a + '-' + b.b : b.b + '-' + b.a;
      if (seen.has(key)) issues.push(`${label}存在重复的键 ${key}`);
      seen.add(key);
      if (![1, 2, 3].includes(b.order)) issues.push(`${label}键级 ${b.order} 非法`);
    }
  };
  checkBonds(r.bondsLeft, left, '反应物');
  checkBonds(r.bondsRight, right, '生成物');
  // 每个左侧原子必须恰好落到一个同元素的右侧原子，to 坐标就是该右侧原子的坐标。
  // 这样动画的 from → to 轨迹才能和右侧键的原子编号对应起来。
  const mappedRight = new Set();
  atoms.forEach((a, i) => {
    const ri = a.toIndex;
    if (!Number.isInteger(ri) || ri < 0 || ri >= right.length) {
      issues.push(`原子 ${i + 1} 的生成物编号 toIndex 无效`);
      return;
    }
    if (mappedRight.has(ri)) issues.push(`生成物原子 ${ri + 1} 被重复配对`);
    mappedRight.add(ri);
    const target = right[ri];
    if (a.elem !== target.elem || a.to[0] !== target.x || a.to[1] !== target.y) {
      issues.push(`原子 ${i + 1} 的 to 坐标与右侧 #${ri + 1} 原子不一致`);
    }
    if (a.toFormula !== target.formula) issues.push(`原子 ${i + 1} 的生成物分子标签与配对目标不一致`);
  });
  if (mappedRight.size !== right.length) issues.push(`生成物有 ${right.length - mappedRight.size} 个原子没有迁移轨迹`);
  // 配对统计必须和实际键集合一致，且尽量保住旧连接：CO 燃烧中每个 CO 原有的 C—O
  // 连接应保留，H2O2 分解至少保留两根 O—H 或一根 O—O 连接（内置数据的预期）。
  const rightBondOrders = new Map(r.bondsRight.map(b => {
    const key = b.a < b.b ? b.a + '-' + b.b : b.b + '-' + b.a;
    return [key, b.order];
  }));
  let keptBonds = 0, sameOrderBonds = 0;
  for (const b of r.bondsLeft) {
    const mapped = [atoms[b.a] && atoms[b.a].toIndex, atoms[b.b] && atoms[b.b].toIndex];
    if (!mapped.every(Number.isInteger)) continue;
    const key = mapped[0] < mapped[1] ? mapped[0] + '-' + mapped[1] : mapped[1] + '-' + mapped[0];
    if (rightBondOrders.has(key)) {
      keptBonds++;
      if (rightBondOrders.get(key) === b.order) sameOrderBonds++;
    }
  }
  if (!r.pairing || r.pairing.keptBonds !== keptBonds || r.pairing.sameOrderBonds !== sameOrderBonds) {
    issues.push('pairing 统计与实际配对不符');
  }
  if (r.id === 'co-combustion' && keptBonds !== 2) issues.push(`CO 燃烧应保留 2 个原有 C—O 连接，实际 ${keptBonds}`);
  if (r.id === 'h2o2-decomposition' && keptBonds < 2) issues.push(`H2O2 分解应保留至少 2 个原有连接，实际 ${keptBonds}`);
  if (!Array.isArray(r.tagsLeft) || r.tagsLeft.length !== (r.reactants || []).length) issues.push('反应物分子标签数与分子数不一致');
  if (!Array.isArray(r.tagsRight) || r.tagsRight.length !== (r.products || []).length) issues.push('生成物分子标签数与分子数不一致');
  if (Array.isArray(r.counts)) {
    const rowCounts = {};
    for (const row of r.counts) rowCounts[row.elem] = row.count;
    if (!sameCounts(rowCounts, tally(left))) issues.push('元素守恒清单与原子统计不一致');
  } else issues.push('缺少 counts 守恒清单');
  try {
    if (!sameCounts(parseFormulaSide(r.reactantText), tally(left))) issues.push('反应物方程式文本与球棍原子数不一致');
    if (!sameCounts(parseFormulaSide(r.productText), tally(right))) issues.push('生成物方程式文本与球棍原子数不一致');
  } catch (e) {
    issues.push(e.message);
  }
  if (issues.length) issues.forEach(msg => fail(`${title}：${msg}`));
  else {
    validatedReactions++;
    pass(`${title.padEnd(12)} ${r.id.padEnd(22)} 变形原子 ${r.atomCount} · 左键 ${r.bondsLeft.length} · 右键 ${r.bondsRight.length} · 保留旧连接 ${r.pairing.keptBonds}/${r.bondsLeft.length} · 元素守恒`);
  }
}

console.log(`\n共 ${molecules} 个内置分子、${reactions.length} 个反应（通过 ${validatedReactions} 个）；失败 ${failures} 项`);
process.exit(failures ? 1 : 0);
