import { SITE_URL, artifact, launchBrowser } from './_harness.mjs';

// Real-Chrome regression for the three week-17 lab enhancements:
// staged bonds, click/keyboard atom tracing, and 0.5x playback.
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}
const near = (a, b, eps = 0.03) => Math.abs(a - b) <= eps;
const setRange = v => page.locator('#eqRange').evaluate((el, val) => {
  el.value = String(val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, v);
const snapshot = () => page.evaluate(() => {
  const svg = document.getElementById('eqSvg');
  const r = window.REACTIONS[0];
  const lines = side => [...[...svg.querySelectorAll('.eq-bond-group')][side].children];
  const atomState = [...svg.querySelectorAll('.eq-atom')].map(el => ({
    t: el.getAttribute('transform'),
    x: Number(/translate\(([-\d.]+) /.exec(el.getAttribute('transform'))[1]),
    y: Number(/ ([-\d.]+)\)/.exec(el.getAttribute('transform'))[1]),
    selected: el.classList.contains('selected'),
    opacity: Number(getComputedStyle(el).opacity)
  }));
  return {
    percent: document.getElementById('eqPercent').textContent,
    value: Number(document.getElementById('eqRange').value),
    btn: document.getElementById('eqPlayBtn').textContent,
    phase: [...document.querySelectorAll('#eqPhases .eq-phase')].findIndex(el => el.classList.contains('on')),
    phasePressed: [...document.querySelectorAll('#eqPhases .eq-phase')].filter(el => el.getAttribute('aria-pressed') === 'true').length,
    slow: document.getElementById('eqSlowBtn').getAttribute('aria-pressed'),
    slowTitle: document.getElementById('eqSlowBtn').title,
    hasTrace: svg.classList.contains('has-trace'),
    selected: atomState.map((a, i) => a.selected ? i : -1).filter(i => i >= 0),
    atomState,
    leftOpacity: Number([...svg.querySelectorAll('.eq-bond-group')][0].style.opacity),
    rightOpacity: Number([...svg.querySelectorAll('.eq-bond-group')][1].style.opacity),
    focusLeft: lines(0).filter(el => el.classList.contains('eq-bond-focus')).length,
    focusRight: lines(1).filter(el => el.classList.contains('eq-bond-focus')).length,
    plainBondOpacity: (() => { const el = [...lines(0), ...lines(1)].find(el => !el.classList.contains('eq-bond-focus')); return el ? Number(getComputedStyle(el).opacity) : null; })(),
    focusLeftOpacity: (() => { const el = [...lines(0)].find(el => el.classList.contains('eq-bond-focus')); return el ? Number(getComputedStyle(el).opacity) : null; })(),
    focusRightOpacity: (() => { const el = [...lines(1)].find(el => el.classList.contains('eq-bond-focus')); return el ? Number(getComputedStyle(el).opacity) : null; })(),
    traceNodes: [...svg.querySelectorAll('.eq-trace-layer > *')].map(el => el.tagName),
    who: document.querySelector('#eqTraceBar .eq-trace-who')?.textContent || '',
    bondsText: document.querySelector('#eqTraceBar .eq-trace-bonds')?.textContent || '',
    hint: document.querySelector('#eqTraceBar .eq-trace-hint')?.textContent || '',
    activeClass: document.activeElement ? document.activeElement.getAttribute('class') : '',
    activeIndex: document.activeElement ? document.activeElement.getAttribute('data-i') : null,
    r
  };
});
const atomCenter = async i => {
  const box = await page.locator('#eqSvg .eq-atom').nth(i).locator('circle').boundingBox();
  if (!box) throw new Error('atom ' + i + ' has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const clickAtom = async i => {
  const c = await atomCenter(i);
  await page.mouse.click(c.x, c.y);
  await page.clock.runFor(250);
  await page.waitForTimeout(220); // CSS opacity transitions use the real renderer clock.
};

try {
  await page.clock.install();
  await page.goto(SITE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => document.querySelectorAll('#eqPicker .eq-pick').length === 7 && document.querySelectorAll('#eqPhases .eq-phase').length === 3, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.evaluate(() => {
    const el = document.getElementById('equationLab');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 30);
  });

  let s = await snapshot();
  check('初始界面：三阶段按钮、慢放按钮和追踪提示都已就位',
    s.phase === 0 && s.phasePressed === 1 && s.slow === 'false' && s.hint.includes('点舞台上的任意原子') && s.traceNodes.length === 0,
    JSON.stringify({ phase: s.phase, slow: s.slow, hint: s.hint }));
  const phaseLabels = await page.locator('#eqPhases .eq-phase').allTextContents();
  check('阶段按钮依次为断键 / 原子迁移 / 成键，并标有对应区间',
    phaseLabels.every((x, i) => x.includes(['断键', '原子迁移', '成键'][i]) && x.includes(['0–22%', '22–78%', '78–100%'][i])),
    JSON.stringify(phaseLabels));
  const r = s.r;

  // Staging invariants at representative scrub positions.
  await setRange(110);
  s = await snapshot();
  check('11%：旧键正在淡出，所有原子尚未移动',
    near(s.leftOpacity, 0.5) && s.rightOpacity === 0 && s.atomState.every((a, i) => near(a.x, r.atoms[i].from[0]) && near(a.y, r.atoms[i].from[1])),
    JSON.stringify({ left: s.leftOpacity, right: s.rightOpacity }));
  await setRange(220);
  s = await snapshot();
  check('22%：旧键完全消失，原子仍在反应物位置',
    s.leftOpacity === 0 && s.rightOpacity === 0 && s.atomState.every((a, i) => near(a.x, r.atoms[i].from[0]) && near(a.y, r.atoms[i].from[1])),
    JSON.stringify({ left: s.leftOpacity, right: s.rightOpacity, phase: s.phase }));
  await setRange(500);
  s = await snapshot();
  const halfway = r.atoms.every((a, i) => near(s.atomState[i].x, (a.from[0] + a.to[0]) / 2) && near(s.atomState[i].y, (a.from[1] + a.to[1]) / 2));
  check('50%：原子沿各自直线移动到中点，新旧键均不显示',
    halfway && s.leftOpacity === 0 && s.rightOpacity === 0 && s.phase === 1,
    JSON.stringify({ left: s.leftOpacity, right: s.rightOpacity, first: s.atomState[0] }));
  await setRange(779);
  s = await snapshot();
  const arrived = r.atoms.every((a, i) => near(s.atomState[i].x, a.to[0]) && near(s.atomState[i].y, a.to[1]));
  check('78% 之前原子已全部到位，但新键还没出现，因而不会出现键等原子',
    arrived && s.leftOpacity === 0 && s.rightOpacity === 0,
    JSON.stringify({ left: s.leftOpacity, right: s.rightOpacity, last: s.atomState.at(-1) }));
  await setRange(890);
  s = await snapshot();
  check('89%：原子保持终点坐标，新键正在淡入',
    s.leftOpacity === 0 && s.rightOpacity >= 0.5 && s.rightOpacity < 1 && s.phase === 2 && arrived,
    JSON.stringify({ left: s.leftOpacity, right: s.rightOpacity, phase: s.phase }));

  // Real mouse click on the carbon atom at the reactant end.
  await setRange(0);
  await clickAtom(0);
  s = await snapshot();
  const carbon = r.atoms[0];
  check('真实鼠标点击 C 原子后，只选中它并显示 a11y 状态',
    s.hasTrace && s.selected.length === 1 && s.selected[0] === 0 && s.phase === 0,
    JSON.stringify({ selected: s.selected, hasTrace: s.hasTrace }));
  check('追踪条说明 CH₄ 中的 C 去往 CO₂ 中的 C，并比较前后图示连接',
    s.who.replace(/\s+/g, '').includes('追踪：CH₄中的C→CO₂中的C') && s.bondsText === '图示连接：C—H ×4 → C=O ×2',
    JSON.stringify({ who: s.who, bonds: s.bondsText }));
  check('左边 4 条 C—H 线高亮、其余键淡出，未选原子也退居背景',
    s.focusLeft === 4 && s.focusLeftOpacity > 0.99 && near(s.plainBondOpacity, 0.2, 0.001) && s.atomState[0].opacity === 1 && near(s.atomState[1].opacity, 0.2, 0.001),
    JSON.stringify({ fl: s.focusLeft, flo: s.focusLeftOpacity, pbo: s.plainBondOpacity, atom0: s.atomState[0].opacity, atom1: s.atomState[1].opacity }));
  const traceGeo = await page.evaluate(() => {
    const path = document.querySelector('.eq-trace-path');
    const target = document.querySelector('.eq-trace-target');
    return path && target ? {
      x1: Number(path.getAttribute('x1')), y1: Number(path.getAttribute('y1')),
      x2: Number(path.getAttribute('x2')), y2: Number(path.getAttribute('y2')),
      cx: Number(target.getAttribute('cx')), cy: Number(target.getAttribute('cy')),
      r: Number(target.getAttribute('r')), dash: getComputedStyle(path).strokeDasharray,
      pointer: getComputedStyle(path.parentElement).pointerEvents,
      marker: path.getAttribute('marker-end')
    } : null;
  });
  const dx = carbon.to[0] - carbon.from[0], dy = carbon.to[1] - carbon.from[1], len = Math.hypot(dx, dy);
  check('金色虚线箭头从所选原子的起点指向其专属终点，终点圈只圈住目标 C，且不挡点击',
    traceGeo && traceGeo.x1 === carbon.from[0] && traceGeo.y1 === carbon.from[1] &&
      near(traceGeo.x2, carbon.to[0] - dx / len * (carbon.r + 7)) && near(traceGeo.y2, carbon.to[1] - dy / len * (carbon.r + 7)) &&
      traceGeo.cx === carbon.to[0] && traceGeo.cy === carbon.to[1] && traceGeo.r === carbon.r + 5 &&
      traceGeo.marker.includes('eqTraceArrowHead') && traceGeo.pointer === 'none',
    JSON.stringify(traceGeo));
  await page.screenshot({ path: artifact('week17-trace-reactant.png'), timeout: 120000 });

  // Scrubbing to product end keeps the selection, and highlights the paired product atom's bonds.
  await setRange(1000);
  s = await snapshot();
  check('拖到 100% 仍保持同一个原子的追踪，右边 4 条 C=O 线高亮、旧键隐藏',
    s.selected[0] === 0 && s.focusRight === 4 && s.focusRightOpacity > 0.99 && s.leftOpacity === 0 && s.rightOpacity === 1 &&
      s.traceNodes.join(',') === 'circle,line',
    JSON.stringify({ selected: s.selected, fr: s.focusRight, fro: s.focusRightOpacity, l: s.leftOpacity, rr: s.rightOpacity }));
  await page.locator('#equationLab').screenshot({ path: artifact('week17-trace-product.png'), timeout: 120000 });

  // Toggle off via the real on-stage target atom, then re-select with the keyboard.
  await clickAtom(0);
  s = await snapshot();
  check('再次点击同一原子即取消追踪：高亮、轨迹和目标圈全部清除',
    !s.hasTrace && s.selected.length === 0 && s.focusLeft === 0 && s.focusRight === 0 && s.traceNodes.length === 0 && s.hint.includes('再点一次取消'),
    JSON.stringify({ hasTrace: s.hasTrace, focusLeft: s.focusLeft, focusRight: s.focusRight, nodes: s.traceNodes }));
  await page.locator('#eqSvg .eq-atom').nth(1).evaluate(el => el.focus());
  const focusOK = await page.evaluate(() => document.activeElement?.classList.contains('eq-atom'));
  await page.keyboard.press('Enter');
  await page.clock.runFor(250);
  await page.waitForTimeout(220);
  s = await snapshot();
  check('键盘 Tab 可聚焦原子，Enter 能选中 H 并给出 C—H ×1 → O—H ×1 的摘要',
    focusOK && s.selected[0] === 1 && s.who.replace(/\s+/g, '').includes('追踪：CH₄中的H→H₂O中的H') && s.bondsText === '图示连接：C—H ×1 → O—H ×1',
    JSON.stringify({ focusOK, selected: s.selected, who: s.who, bonds: s.bondsText }));
  await page.locator('#eqTraceBar .eq-trace-clear').click();
  await page.clock.runFor(20);
  s = await snapshot();
  check('点击“取消追踪”后焦点回到刚才的原子，可以马上再次用键盘选择',
    !s.hasTrace && s.activeClass === 'eq-atom' && s.activeIndex === '1' && s.traceNodes.length === 0,
    JSON.stringify({ activeClass: s.activeClass, activeIndex: s.activeIndex }));
  await page.keyboard.press('Space');
  await page.clock.runFor(250);
  await page.waitForTimeout(220);
  s = await snapshot();
  check('焦点回到原子后，空格键可以再次开启追踪',
    s.hasTrace && s.selected[0] === 1,
    JSON.stringify({ selected: s.selected }));
  await page.locator('#eqTraceBar .eq-trace-clear').click();
  await page.clock.runFor(20);

  // Phase shortcut buttons should jump, pause and update their own state.
  await page.locator('#eqPhases .eq-phase').nth(2).click();
  s = await snapshot();
  check('点“③ 成键”跳到 89%、暂停播放，三段按钮只有第三段点亮',
    s.phase === 2 && s.phasePressed === 1 && s.percent === '89%' && s.value === 890 && s.btn.includes('继续播放') &&
      s.leftOpacity === 0 && s.rightOpacity >= 0.5 && s.atomState.every((a, i) => near(a.x, r.atoms[i].to[0]) && near(a.y, r.atoms[i].to[1])),
    JSON.stringify({ percent: s.percent, phase: s.phase, btn: s.btn }));
  await page.locator('#eqPhases .eq-phase').nth(0).click();
  s = await snapshot();
  const atomsAtReactants = s.atomState.every((a, i) => near(a.x, r.atoms[i].from[0]) && near(a.y, r.atoms[i].from[1]));
  check('点“① 断键”跳到 11% 的半淡出画面，原子还在反应物位置，旧键仍可见',
    s.phase === 0 && s.percent === '11%' && s.value === 110 && atomsAtReactants && near(s.leftOpacity, 0.5) && s.rightOpacity === 0,
    JSON.stringify({ percent: s.percent, phase: s.phase, left: s.leftOpacity }));
  await page.locator('#eqPhases .eq-phase').nth(1).click();
  s = await snapshot();
  check('点“② 原子迁移”跳到 50% 的中间画面，中间状态不显示任何键',
    s.phase === 1 && s.percent === '50%' && s.value === 500 && s.leftOpacity === 0 && s.rightOpacity === 0,
    JSON.stringify({ percent: s.percent, phase: s.phase }));

  // 0.5x timing: compare one 1600 ms playback window with slow mode off/on.
  await page.locator('#eqProductsBtn').click();
  await page.locator('#eqPlayBtn').click();
  await page.clock.runFor(1600);
  const normal = await snapshot();
  await page.locator('#eqPlayBtn').click();
  await page.locator('#eqReactantsBtn').click();
  await page.locator('#eqSlowBtn').click();
  s = await snapshot();
  check('慢放按钮切换为按下状态，并更新说明文字', s.slow === 'true' && s.slowTitle.includes('已开启慢放'), s.slowTitle);
  await page.locator('#eqPlayBtn').click();
  await page.clock.runFor(1600);
  const slow = await snapshot();
  await page.locator('#eqPlayBtn').click();
  check('同样播放 1600ms：正常约 50%，0.5× 慢放约 25%，时长确实加倍',
    normal.value >= 480 && normal.value <= 520 && slow.value >= 235 && slow.value <= 270 && slow.btn.includes('暂停'),
    JSON.stringify({ normal: normal.value, slow: slow.value, normalPercent: normal.percent, slowPercent: slow.percent }));
  await page.locator('#eqSlowBtn').click();
  s = await snapshot();
  check('再点“慢放 0.5×”恢复 1×，并恢复原来的提示', s.slow === 'false' && s.slowTitle.includes('动画时长加倍，方便看清'), s.slowTitle);

  // Re-render/switch reaction should clear selection and keep the transport coherent.
  await page.locator('#eqPhases .eq-phase').nth(1).click();
  await clickAtom(0);
  await page.locator('#eqPicker .eq-pick[data-eq="5"]').click();
  s = await snapshot();
  const r5 = await page.evaluate(() => window.REACTIONS[5]);
  check('带着追踪选中状态切换反应：轨迹清空、状态归零，新反应也可立即选中自己的 N 原子',
    !s.hasTrace && s.selected.length === 0 && s.percent === '0%' && s.phase === 0 && s.atomState.length === r5.atoms.length,
    JSON.stringify({ hasTrace: s.hasTrace, selected: s.selected, percent: s.percent, count: s.atomState.length }));
  const nIndex = r5.atoms.findIndex(a => a.elem === 'N' && a.fromFormula === 'N₂');
  await clickAtom(nIndex);
  s = await snapshot();
  check('合成氨：追踪 N₂ 中的 N → NH₃ 中的 N，N≡N 变成 3 条 N—H 线',
    s.selected[0] === nIndex && s.who.replace(/\s+/g, '').includes('追踪：N₂中的N→NH₃中的N') && s.bondsText === '图示连接：N≡N ×1 → N—H ×3' && s.focusRight === 3,
    JSON.stringify({ nIndex, who: s.who, bonds: s.bondsText, fr: s.focusRight }));
  await page.locator('#eqTraceBar .eq-trace-clear').click();
  await page.locator('#eqPicker .eq-pick[data-eq="0"]').click();
  await clickAtom(0);
  await page.clock.runFor(200);
  await page.evaluate(() => {
    const el = document.getElementById('equationLab');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 20);
  });
  await page.locator('#equationLab').screenshot({ path: artifact('05-atom-trace.png'), timeout: 120000 });
  console.log('TRACE_SCREENSHOT saved');

  console.log('PAGE_ERRORS', errors.length, JSON.stringify(errors));
  const failed = results.filter(x => !x.ok);
  console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed, pageErrors=${errors.length}`);
  if (failed.length || errors.length) process.exitCode = 1;
} catch (e) {
  console.log('TEST_ERROR', e && e.stack || String(e));
  process.exitCode = 1;
} finally {
  await browser.close();
}
