import { SITE_URL, artifact, launchBrowser } from './_harness.mjs';

const URL = SITE_URL;
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const pageErrors = [];
page.on('pageerror', e => { pageErrors.push(e.message); console.log('PAGEERROR', e.message); });
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE ERROR', m.text()); });
await page.addInitScript(() => {
  let lib;
  Object.defineProperty(window, '$3Dmol', {
    configurable: true,
    get() { return lib; },
    set(v) {
      lib = v;
      if (!v || v.__testWrapped) return;
      v.__testWrapped = true;
      // createViewer is a non-configurable getter in the minified bundle, so
      // capture viewer instances at the prototype render method instead.
      const proto = v.GLViewer && v.GLViewer.prototype;
      if (proto && !proto.__testWrapped) {
        const origRender = proto.render;
        proto.render = function () {
          const list = window.__testViewers || (window.__testViewers = []);
          if (!list.includes(this)) list.push(this);
          return origRender.apply(this, arguments);
        };
        proto.__testWrapped = true;
      }
    }
  });
});
page.setDefaultTimeout(120000);
await page.goto(URL, { timeout: 120000, waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2200);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}

const viewers = await page.evaluate(() => (window.__testViewers || []).map((v, i) => ({
  i, container: v.container && v.container.id, atoms: v.selectedAtoms({}).length
})));
console.log('VIEWERS', JSON.stringify(viewers));
const getViewer = (id) => `window.__testViewers[${viewers.find(v => v.container === id).i}]`;

// ---- atom lab initial state
const initial = await page.evaluate(() => ({
  badge: document.getElementById('atomCountBadge').textContent,
  status: document.getElementById('atomStatus').textContent,
  formula: document.getElementById('atomSelectedFormula').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  select: document.getElementById('atomMoleculeSelect').value,
  chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => b.innerText.replace(/\s+/g, ' ').trim()),
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length,
  mainAtoms: window.__testViewers.find(v => v.container.id === 'atomViewer').selectedAtoms({}).length
}));
check('原子实验室初始：9 原子乙醇', initial.mainAtoms === 9 && initial.miniAtoms === 9 && initial.badge.includes('9') && initial.remain === 'C₂H₆O' && initial.select === '0', JSON.stringify(initial));
check('元素筛选按钮：C×2 / H×6 / O×1', JSON.stringify(initial.chips) === JSON.stringify(['C 2', 'H 6', 'O 1']), JSON.stringify(initial.chips));

await page.locator('#atomLab').scrollIntoViewIfNeeded();
await page.waitForTimeout(150);
const clickAtom = async (elem, n = 0) => {
  const result = await page.evaluate(({ id, elem, n }) => {
    const v = window.__testViewers.find(v => v.container.id === id);
    const atoms = v.selectedAtoms({}).filter(a => a.elem === elem);
    const a = atoms[n];
    if (!a) return null;
    const p = v.modelToScreen(a);
    const r = v.container.getBoundingClientRect();
    // 3Dmol's modelToScreen returns page coordinates (scroll offsets included).
    return { x: p.x - window.scrollX, y: p.y - window.scrollY, index: a.index, p, scroll: [window.scrollX, window.scrollY], r: { left: r.left, top: r.top, width: r.width, height: r.height } };
  }, { id: 'atomViewer', elem, n });
  if (!result) throw new Error('clickAtom: atom not found ' + elem + ' ' + n);
  console.log('CLICKTARGET', elem, JSON.stringify(result));
  await page.mouse.click(result.x, result.y);
  await page.waitForTimeout(120);
  return result;
};

// actual 3D canvas click on one H atom
const clickInfo = await clickAtom('H', 0);
console.log('CLICK H', JSON.stringify(clickInfo));
let s = await page.evaluate(() => ({
  selected: document.getElementById('atomSelectedCount').textContent,
  formula: document.getElementById('atomSelectedFormula').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  remainHint: document.getElementById('atomRemainHint').textContent,
  picked: [...document.querySelectorAll('#atomSelectedList .atom-picked')].map(n => n.textContent),
  chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => ({ el: b.dataset.el, cls: b.className, pressed: b.getAttribute('aria-pressed') })),
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length,
  styles: window.__testViewers.find(v => v.container.id === 'atomViewer').selectedAtoms({}).filter(a => a.elem === 'H').slice(0, 2).map(a => a.style)
}));
check('真实点击 3D 画布中的 H 原子后选中 1 个', s.selected === '1' && s.picked.length === 1 && s.miniAtoms === 8, JSON.stringify(s.picked));
check('选 1 个 H 后剩余分子式 C₂H₅O', s.remain === 'C₂H₅O', s.remain + ' | ' + s.remainHint);
check('H 元素按钮显示部分选中(partial)', s.chips.find(c => c.el === 'H').cls.includes('partial'), JSON.stringify(s.chips));
check('选中原子使用金色样式且文案不再声称透明', s.styles.some(st => st.sphere && !st.sphere.opacity && String(st.sphere.color).toLowerCase().includes('ffd166')) && s.remainHint.includes('金色'), JSON.stringify(s.styles));

// screenshot selected one H for visual check
await page.waitForTimeout(200);
if (process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-atom-one-H.png'), timeout: 180000 });

// click H element chip → select all 6 H
await page.locator('#atomElementChips .el-chip[data-el="H"]').click();
await page.waitForTimeout(180);
s = await page.evaluate(() => ({
  selected: document.getElementById('atomSelectedCount').textContent,
  formula: document.getElementById('atomSelectedFormula').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  remainHint: document.getElementById('atomRemainHint').textContent,
  picked: document.querySelectorAll('#atomSelectedList .atom-picked').length,
  chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => ({ el: b.dataset.el, cls: b.className, pressed: b.getAttribute('aria-pressed') })),
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length,
  miniBonds: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).reduce((n, a) => n + a.bonds.length, 0) / 2,
  miniEmpty: document.getElementById('atomMiniEmpty').className
}));
check('点 H 元素按钮后选中 6 个 H、剩余 C₂O', s.selected === '6' && s.remain === 'C₂O' && s.formula.includes('H₆') && s.miniAtoms === 3, JSON.stringify(s));
check('全选 H 后 H 按钮为选中态且预览剩 2 根键', s.chips.find(c => c.el === 'H').cls.includes('on') && s.chips.find(c => c.el === 'H').pressed === 'true' && s.miniBonds === 2 && s.miniEmpty.includes('hidden'), JSON.stringify(s.chips));
if (process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-atom-no-H.png'), timeout: 180000 });

// deselect one H by clicking a picked tag
await page.locator('#atomSelectedList .atom-picked').first().click();
await page.waitForTimeout(100);
let sel5 = await page.locator('#atomSelectedCount').innerText();
let remain5 = await page.locator('#atomRemainFormula').innerText();
check('点选中列表里的 H 标签可取消单个选择', sel5 === '5' && remain5 === 'C₂HO', sel5 + ' / ' + remain5);

// clicking H chip when 5 of 6 are selected selects the rest; next click clears all H
await page.locator('#atomElementChips .el-chip[data-el="H"]').click();
await page.waitForTimeout(80);
let sel6 = await page.locator('#atomSelectedCount').innerText();
await page.locator('#atomElementChips .el-chip[data-el="H"]').click();
await page.waitForTimeout(80);
let sel0 = await page.locator('#atomSelectedCount').innerText();
check('H 元素按钮：部分选中→补全全部，全选后再点→全部取消', sel6 === '6' && sel0 === '0', sel6 + ' → ' + sel0);

// all atoms selected via C/O/H chips
await page.locator('#atomElementChips .el-chip[data-el="C"]').click();
await page.locator('#atomElementChips .el-chip[data-el="O"]').click();
await page.locator('#atomElementChips .el-chip[data-el="H"]').click();
await page.waitForTimeout(120);
let allSel = await page.evaluate(() => ({
  selected: document.getElementById('atomSelectedCount').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  hint: document.getElementById('atomRemainHint').textContent,
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length,
  miniEmpty: document.getElementById('atomMiniEmpty').className,
  miniEmptyText: document.getElementById('atomMiniEmpty').textContent,
  emptyDisplay: getComputedStyle(document.getElementById('atomMiniEmpty')).display,
  badge: document.getElementById('atomCountBadge').textContent
}));
check('全选 9 个原子 → 空预览提示（无剩余原子）', allSel.selected === '9' && allSel.remain === '∅' && allSel.miniAtoms === 0 && !allSel.miniEmpty.includes('hidden') && allSel.emptyDisplay !== 'none', JSON.stringify(allSel));
if (process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-atom-all-selected.png'), timeout: 180000 });

await page.locator('#atomClearBtn').click();
await page.waitForTimeout(100);
let afterClear = await page.evaluate(() => ({
  selected: document.getElementById('atomSelectedCount').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length
}));
check('清除筛选恢复 9 原子乙醇', afterClear.selected === '0' && afterClear.remain === 'C₂H₆O' && afterClear.miniAtoms === 9, JSON.stringify(afterClear));

// pick mode off should disable canvas click, on re-enables
await page.locator('#atomPickBtn').click();
let pickOff = await page.evaluate(() => ({ text: document.getElementById('atomPickBtn').textContent, pressed: document.getElementById('atomPickBtn').getAttribute('aria-pressed'), status: document.getElementById('atomStatus').textContent }));
await clickAtom('C', 0);
let selOff = await page.locator('#atomSelectedCount').innerText();
check('点选模式关闭后可旋转但不会改变筛选', pickOff.pressed === 'false' && pickOff.text.includes('关') && selOff === '0', pickOff.text + ' / ' + selOff);
await page.locator('#atomPickBtn').click();
await page.waitForTimeout(80);
await clickAtom('C', 0);
let selOn = await page.locator('#atomSelectedCount').innerText();
check('重新开启点选模式后可选中原子', selOn === '1', selOn);
await page.locator('#atomClearBtn').click();

// switch molecule, verify reset and counts
await page.locator('#atomMoleculeSelect').selectOption('1');
await page.waitForTimeout(180);
let benzene = await page.evaluate(() => ({
  selected: document.getElementById('atomSelectedCount').textContent,
  remain: document.getElementById('atomRemainFormula').textContent,
  badge: document.getElementById('atomCountBadge').textContent,
  mainAtoms: window.__testViewers.find(v => v.container.id === 'atomViewer').selectedAtoms({}).length,
  miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length,
  chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => b.dataset.el + ':' + b.innerText.replace(/\s+/g, ' ').split(' ').pop()).join(',')
}));
check('切换到苯：12 原子、选择清空、元素按钮 C6 H6', benzene.selected === '0' && benzene.badge.includes('12') && benzene.remain === 'C₆H₆' && benzene.mainAtoms === 12 && benzene.miniAtoms === 12 && benzene.chips.includes('H:6'), JSON.stringify(benzene));
await page.locator('#atomElementChips .el-chip[data-el="H"]').click();
await page.waitForTimeout(100);
let benzeneNoH = await page.evaluate(() => ({ selected: document.getElementById('atomSelectedCount').textContent, remain: document.getElementById('atomRemainFormula').textContent, miniAtoms: window.__testViewers.find(v => v.container.id === 'atomMiniViewer').selectedAtoms({}).length }));
check('苯去掉 6 个 H 后只剩 C₆ 六元环', benzeneNoH.selected === '6' && benzeneNoH.remain === 'C₆' && benzeneNoH.miniAtoms === 6, JSON.stringify(benzeneNoH));
if (process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-atom-benzene-no-H.png'), timeout: 180000 });

await page.locator('#atomMoleculeSelect').selectOption('2');
await page.waitForTimeout(200);
let glucose = await page.evaluate(() => ({ badge: document.getElementById('atomCountBadge').textContent, remain: document.getElementById('atomRemainFormula').textContent, chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => b.dataset.el + ':' + b.lastElementChild.textContent).join(',') }));
check('切换到葡萄糖：24 原子 C6H12O6', glucose.badge.includes('24') && glucose.remain === 'C₆H₁₂O₆' && glucose.chips === 'C:6,H:12,O:6', JSON.stringify(glucose));
await page.locator('#atomMoleculeSelect').selectOption('0');
await page.waitForTimeout(150);

// ---- reaction lab
const eqInitial = await page.evaluate(() => ({
  picks: document.querySelectorAll('#eqPicker .eq-pick').length,
  selected: document.querySelectorAll('#eqPicker .eq-pick[aria-selected="true"]').length,
  title: document.getElementById('eqTitleLine').textContent,
  percent: document.getElementById('eqPercent').textContent,
  atoms: document.querySelectorAll('#eqSvg .eq-atom').length,
  left: document.querySelectorAll('#eqSvg .eq-bond-group')[0].style.opacity,
  right: document.querySelectorAll('#eqSvg .eq-bond-group')[1].style.opacity
}));
check('方程式实验室初始：7 个反应、默认甲烷燃烧 9 原子、0%', eqInitial.picks === 7 && eqInitial.selected === 1 && eqInitial.atoms === 9 && eqInitial.percent === '0%' && eqInitial.left === '1' && eqInitial.right === '0', JSON.stringify(eqInitial));

await page.locator('#equationLab').scrollIntoViewIfNeeded();
await page.waitForTimeout(150);
const setRange = async (v) => {
  await page.locator('#eqRange').evaluate((el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await page.waitForTimeout(70);
};
const eqSnapshot = async () => page.evaluate(() => {
  const r = window.REACTIONS[0];
  const nodes = [...document.querySelectorAll('#eqSvg .eq-atom')];
  const transforms = nodes.map(n => n.getAttribute('transform'));
  const centers = nodes.map(n => [...n.querySelector('circle').attributes].filter(a => a.name === 'r').map(a => Number(a.value))[0]);
  return {
    percent: document.getElementById('eqPercent').textContent,
    range: document.getElementById('eqRange').value,
    transforms,
    opacities: [...document.querySelectorAll('#eqSvg .eq-bond-group, #eqSvg .eq-tag-group')].map(n => n.style.opacity),
    playText: document.getElementById('eqPlayBtn').textContent,
    reactedAtoms: r.atoms.map(a => [a.from, a.to]),
    radii: r.atoms.map(a => a.r),
    centers
  };
});
await setRange(500);
let mid = await eqSnapshot();
let parse = tr => { const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(tr); return [Number(m[1]), Number(m[2])]; };
let allMid = mid.transforms.every((tr, i) => { const [x, y] = parse(tr); return Math.abs(x - mid.reactedAtoms[i][0][0] / 2 - mid.reactedAtoms[i][1][0] / 2) < 0.011 && Math.abs(y - mid.reactedAtoms[i][0][1] / 2 - mid.reactedAtoms[i][1][1] / 2) < 0.011; });
check('拖动时间轴到 50%：所有原子位于 from→to 中点', mid.percent === '50%' && mid.range === '500' && allMid, mid.percent + ' ' + JSON.stringify(mid.transforms.slice(0, 2)));
check('50% 时旧的键已断、新的键尚未出现', mid.opacities.every(o => Number(o) === 0), JSON.stringify(mid.opacities));

await setRange(1000);
let end = await eqSnapshot();
let allEnd = end.transforms.every((tr, i) => { const [x, y] = parse(tr); return Math.abs(x - end.reactedAtoms[i][1][0]) < 0.011 && Math.abs(y - end.reactedAtoms[i][1][1]) < 0.011; });
check('拖到 100%：全部原子到生成物坐标，新键完全显示', end.percent === '100%' && allEnd && Number(end.opacities[1]) === 1 && Number(end.opacities[3]) === 1 && Number(end.opacities[0]) === 0, end.percent + ' / ' + JSON.stringify(end.opacities));
if (process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-eq-at-100.png'), timeout: 180000 });

await page.locator('#eqReactantsBtn').click();
await page.waitForTimeout(70);
check('「反应物」按钮回到 0%', (await page.locator('#eqPercent').innerText()) === '0%');
await page.locator('#eqProductsBtn').click();
await page.waitForTimeout(70);
check('「生成物」按钮跳到 100%', (await page.locator('#eqPercent').innerText()) === '100%');

// 播放 / 暂停 / 循环由 test-playback.mjs 用可控时钟单独验证，避免无 GPU 的 headless 环境节流 rAF。

// switch all 7 reactions and verify structure counts + reset to 0
for (let i = 0; i < 7; i++) {
  await page.locator(`#eqPicker .eq-pick[data-eq="${i}"]`).click();
  await page.waitForTimeout(80);
  const r = await page.evaluate(i => ({
    selected: document.querySelectorAll('#eqPicker .eq-pick[aria-selected="true"]').length,
    selectedIdx: [...document.querySelectorAll('#eqPicker .eq-pick')].findIndex(b => b.getAttribute('aria-selected') === 'true'),
    percent: document.getElementById('eqPercent').textContent,
    atoms: document.querySelectorAll('#eqSvg .eq-atom').length,
    expectAtoms: window.REACTIONS[i].atomCount,
    title: document.getElementById('eqTitleLine').textContent,
    expectTitle: window.REACTIONS[i].title,
    allCircles: [...document.querySelectorAll('#eqSvg .eq-atom circle')].every(n => Number(n.getAttribute('r')) >= 14),
    eqText: document.getElementById('eqEquation').innerText.replace(/\s+/g, ' ')
  }), i);
  check(`切换到反应 ${i + 1}：${r.expectTitle}`, r.selected === 1 && r.selectedIdx === i && r.percent === '0%' && r.atoms === r.expectAtoms && r.title.includes(r.expectTitle) && r.allCircles, JSON.stringify(r));
  if (i === 5 && process.env.SHOTS === '1') await page.screenshot({ path: artifact('lab-eq-ammonia-0.png'), timeout: 180000 });
}

// keyboard change on tab list
await page.locator('#eqPicker .eq-pick[data-eq="2"]').click();
await page.waitForTimeout(80);
await page.locator('#eqPicker .eq-pick[data-eq="2"]').focus();
await page.keyboard.press('ArrowDown');
await page.waitForTimeout(80);
let kb = await page.evaluate(() => ({ idx: [...document.querySelectorAll('#eqPicker .eq-pick')].findIndex(b => b.getAttribute('aria-selected') === 'true'), focused: document.activeElement && document.activeElement.dataset.eq }));
check('方程式列表支持方向键切换并保持焦点', kb.idx === 3 && kb.focused === '3', JSON.stringify(kb));

// horizontal overflow at desktop width
let overflowDesktop = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
check('1600 桌面宽度无横向溢出', overflowDesktop.sw <= overflowDesktop.iw, JSON.stringify(overflowDesktop));

console.log('ERRORS', pageErrors.length, JSON.stringify(pageErrors));
const failed = results.filter(r => !r.ok);
console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed, pageErrors=${pageErrors.length}`);
await browser.close();
if (failed.length || pageErrors.length) process.exitCode = 1;
