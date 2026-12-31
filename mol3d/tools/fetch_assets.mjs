// 抓取 3Dmol.js 与内置离线分子库（一次性资源准备脚本）
// 运行：node tools/fetch_assets.mjs

import { writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
mkdirSync(join(root, 'vendor'), { recursive: true });
mkdirSync(join(root, 'data'), { recursive: true });

const UA = { 'User-Agent': 'mol3d-course-demo/1.0' };

async function get(url, asText = true) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return asText ? res.text() : Buffer.from(await res.arrayBuffer());
}

// ---------------------------------------------------------------- 1. 3Dmol.js
const libPath = join(root, 'vendor', '3Dmol-min.js');
if (!existsSync(libPath) || statSync(libPath).size < 200000) {
  const sources = [
    'https://cdn.jsdelivr.net/npm/3dmol@2.5.3/build/3Dmol-min.js',
    'https://unpkg.com/3dmol@2.5.3/build/3Dmol-min.js',
    'https://3dmol.org/build/3Dmol-min.js',
  ];
  for (const src of sources) {
    try {
      const buf = await get(src, false);
      if (buf.length > 200000) {
        writeFileSync(libPath, buf);
        console.log(`3Dmol.js 已保存：${buf.length} 字节，来源 ${src}`);
        break;
      }
    } catch (err) {
      console.log(`试试下一个源：${src} -> ${err.message}`);
    }
  }
} else {
  console.log('3Dmol.js 已存在，跳过');
}

// ---------------------------------------------------------------- 2. 分子库
const PICKS = [
  [962, '水', 'Water', 'H2O'],
  [297, '甲烷', 'Methane', 'CH4'],
  [887, '甲醇', 'Methanol', 'CH4O'],
  [702, '乙醇', 'Ethanol', 'C2H6O'],
  [8254, '二甲醚', 'Dimethyl ether', 'C2H6O'],
  [7843, '正丁烷', 'Butane', 'C4H10'],
  [6360, '异丁烷', 'Isobutane', 'C4H10'],
  [5793, '葡萄糖', 'D-Glucose', 'C6H12O6'],
  [439709, '果糖', 'D-Fructose', 'C6H12O6'],
  [6036, '半乳糖', 'Galactose', 'C6H12O6'],
  [241, '苯', 'Benzene', 'C6H6'],
  [176, '乙酸', 'Acetic acid', 'C2H4O2'],
  [1031, '正丙醇', 'Propan-1-ol', 'C3H8O'],
  [3776, '异丙醇', 'Propan-2-ol', 'C3H8O'],
  [1140, '甲苯', 'Toluene', 'C7H8'],
  [1176, '尿素', 'Urea', 'CH4N2O'],
  [750, '甘氨酸', 'Glycine', 'C2H5NO2'],
  [2244, '阿司匹林', 'Aspirin', 'C9H8O4'],
  [2519, '咖啡因', 'Caffeine', 'C8H10N4O2'],
  [5988, '蔗糖', 'Sucrose', 'C12H22O11'],
];

const PUG = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound';

/** 精简 SDF：只保留 counts / atom / bond 块，坐标保留 2 位小数，去掉属性块 */
function compactSdf(sdf) {
  const lines = sdf.replace(/\r/g, '').split('\n');
  const countsIdx = lines.findIndex((l) => /\d+\s+\d+\s/.test(l) && /V2000/.test(l));
  if (countsIdx < 0) return null;
  const counts = lines[countsIdx];
  const na = parseInt(counts.slice(0, 3), 10);
  const nb = parseInt(counts.slice(3, 6), 10);
  const atoms = [];
  for (let i = 0; i < na; i++) {
    const l = lines[countsIdx + 1 + i] || '';
    const x = (+l.slice(0, 10)).toFixed(2);
    const y = (+l.slice(10, 20)).toFixed(2);
    const z = (+l.slice(20, 30)).toFixed(2);
    const sym = l.slice(31, 34).trim();
    atoms.push(`${x.padStart(10)}${y.padStart(10)}${z.padStart(10)} ${sym.padEnd(3)}0  0  0  0  0  0  0  0  0  0  0  0`);
  }
  const bonds = [];
  for (let i = 0; i < nb; i++) {
    const l = lines[countsIdx + 1 + na + i] || '';
    const a = l.slice(0, 3).trim().padStart(3);
    const b = l.slice(3, 6).trim().padStart(3);
    const order = (l.slice(6, 9).trim() || '1').padStart(3);
    bonds.push(`${a}${b}${order}  0  0  0  0`);
  }
  return ['', '  mol3d  3D', '', `${String(na).padStart(3)}${String(nb).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`, ...atoms, ...bonds, 'M  END', ''].join('\n');
}

const out = {};
const aliases = {};
let ok = 0;

for (const [cid, zh, en, formula] of PICKS) {
  try {
    const [sdf, propRaw] = await Promise.all([
      get(`${PUG}/cid/${cid}/record/SDF?record_type=3d`),
      get(`${PUG}/cid/${cid}/property/Title,MolecularWeight,IUPACName/JSON`),
    ]);
    const p = JSON.parse(propRaw).PropertyTable.Properties[0];
    const compact = compactSdf(sdf);
    if (!compact) throw new Error('SDF 解析失败');
    (out[formula] ||= []).push({
      cid,
      name: p.Title || en,
      zh,
      formula,
      mw: p.MolecularWeight || '',
      iupac: p.IUPACName || '',
      sdf: compact,
    });
    aliases[zh] = cid;
    aliases[en] = cid;
    ok++;
    console.log(`ok ${cid} ${zh} ${compact.length}B`);
  } catch (err) {
    console.log(`skip ${cid} ${zh}: ${err.message}`);
  }
}

const body = `// 自动生成，请勿手改：node tools/fetch_assets.mjs
// 内置离线分子库：按分子式分组，用于无网络或 PubChem 不可达时兜底。
window.MOL_FALLBACK = ${JSON.stringify(out, null, 1)};
window.MOL_ALIASES = ${JSON.stringify(aliases, null, 1)};
`;
writeFileSync(join(root, 'data', 'molecules.js'), body, 'utf8');
console.log(`完成：${ok} 个分子，molecules.js ${Buffer.byteLength(body)} 字节`);
