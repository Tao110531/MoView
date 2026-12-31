import { SITE_URL, launchBrowser } from './_harness.mjs';

// Headless Chrome without a GPU throttles requestAnimationFrame heavily. Use a controllable
// browser clock so playback can be checked deterministically, including the exact 50% frame.
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' | ' + detail : ''));
}
const state = () => page.evaluate(() => ({
  percent: document.getElementById('eqPercent').textContent,
  value: document.getElementById('eqRange').value,
  btn: document.getElementById('eqPlayBtn').textContent,
  playing: document.getElementById('eqPlayBtn').textContent.includes('暂停'),
  loop: document.getElementById('eqLoop').checked,
  selected: [...document.querySelectorAll('#eqPicker .eq-pick')].findIndex(b => b.getAttribute('aria-selected') === 'true'),
  tx: [...document.querySelectorAll('#eqSvg .eq-atom')].map(n => n.getAttribute('transform')),
  bonds: [...document.querySelectorAll('#eqSvg .eq-bond-group')].map(n => Number(n.style.opacity))
}));
const click = sel => page.locator(sel).evaluate(el => el.click());
const setRange = v => page.locator('#eqRange').evaluate((el, val) => { el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
const parse = tr => { const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(tr); return [Number(m[1]), Number(m[2])]; };

try {
  await page.clock.install();
  await page.goto(SITE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => document.querySelectorAll('#eqPicker .eq-pick').length === 7 && document.getElementById('eqPlayBtn'), null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
  await page.evaluate(() => {
    const el = document.getElementById('equationLab');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120);
  });

  let s = await state();
  check('可控时钟下仍处于初始 0%', s.percent === '0%' && s.btn.includes('播放变形') && s.selected === 0, JSON.stringify(s));

  await click('#eqPlayBtn');
  await page.clock.runFor(1600);
  s = await state();
  const r = await page.evaluate(() => window.REACTIONS[0].atoms.map(a => [a.from, a.to]));
  const pApprox = Number(s.value) / 1000;
  const move = Math.min(1, Math.max(0, (pApprox - 0.22) / 0.56));
  const eased = move < 0.5 ? 4 * move * move * move : 1 - Math.pow(-2 * move + 2, 3) / 2;
  const onMid = s.tx.every((tr, i) => {
    const [x, y] = parse(tr);
    // The slider stores an integer 0–1000 value; near mid-migration a 0.001 rounding
    // difference is amplified by the steeper part of the cubic (about 1.5 px here).
    return Math.abs(x - (r[i][0][0] + (r[i][1][0] - r[i][0][0]) * eased)) < 3 &&
      Math.abs(y - (r[i][0][1] + (r[i][1][1] - r[i][0][1]) * eased)) < 3;
  });
  check('播放约 1600ms：进度显示 50%，原子按缓动曲线到达中点，旧键已断新键未成', s.percent === '50%' && s.playing && onMid && s.bonds.every(o => o === 0), JSON.stringify({ percent: s.percent, value: s.value, btn: s.btn, bonds: s.bonds, tx0: s.tx[0] }));
  await page.clock.runFor(100);
  const beforePause = await state();
  await click('#eqPlayBtn');
  const pausedPercent = (await state()).percent;
  await page.clock.runFor(350);
  s = await state();
  check('暂停后时间继续流逝，百分比和原子位置保持不变', beforePause.playing && pausedPercent !== '0%' && s.percent === pausedPercent && !s.playing && s.btn.includes('继续播放') && s.tx.join('|') === beforePause.tx.join('|'), JSON.stringify({ beforePause: beforePause.percent, pausedPercent, after: s.percent, btn: s.btn }));
  const pausedAt = Number(pausedPercent.replace('%', ''));

  await click('#eqPlayBtn');
  await page.clock.runFor(160);
  s = await state();
  check('继续播放：从暂停处前进，不回到 0%', s.playing && Number(s.percent.replace('%', '')) > pausedAt, JSON.stringify({ pausedAt, resumed: s.percent, btn: s.btn }));

  await page.clock.runFor(4000);
  s = await state();
  check('到达 100% 自动停止并显示重播', s.percent === '100%' && !s.playing && s.btn.includes('重播'), JSON.stringify({ percent: s.percent, btn: s.btn }));

  await click('#eqPlayBtn');
  await page.clock.runFor(64);
  s = await state();
  check('重播会从 0% 重新开始', s.playing && Number(s.percent.replace('%', '')) > 0 && Number(s.percent.replace('%', '')) < 10, JSON.stringify({ percent: s.percent, btn: s.btn }));

  await click('#eqPicker .eq-pick[data-eq="2"]');
  s = await state();
  check('播放中切换反应：暂停并回到新反应 0%', s.selected === 2 && s.percent === '0%' && s.btn.includes('播放变形') && !s.playing, JSON.stringify({ selected: s.selected, percent: s.percent, btn: s.btn }));
  await page.clock.runFor(500);
  s = await state();
  check('切换后不会残留上一次播放的定时器', s.percent === '0%' && s.btn.includes('播放变形'), JSON.stringify({ percent: s.percent, btn: s.btn }));

  await click('#eqPicker .eq-pick[data-eq="0"]');
  await page.locator('#eqLoop').evaluate(el => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await setRange(950);
  await click('#eqPlayBtn');
  await page.clock.runFor(200);
  const endHold = await state();
  check('循环模式：到达 100% 后保持 0.9 秒', endHold.percent === '100%' && endHold.playing, JSON.stringify({ percent: endHold.percent, btn: endHold.btn }));
  await page.clock.runFor(1000);
  s = await state();
  check('循环模式：停顿后自动回到开头继续播放', s.playing && s.btn.includes('暂停') && Number(s.percent.replace('%', '')) > 0 && Number(s.percent.replace('%', '')) < 10, JSON.stringify({ percent: s.percent, btn: s.btn }));
  check('循环已配置为勾选状态', s.loop === true);

  await click('#eqPlayBtn');
  await page.clock.runFor(500);
  await page.locator('#eqLoop').evaluate(el => { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await click('#eqProductsBtn');
  s = await state();
  check('关闭循环并点击生成物：停止在 100%', s.percent === '100%' && !s.playing && s.btn.includes('重播'), JSON.stringify({ percent: s.percent, btn: s.btn }));

  console.log('ERRORS', errors.length, JSON.stringify(errors));
  const failed = results.filter(r => !r.ok);
  console.log(`SUMMARY: ${results.length - failed.length}/${results.length} passed, pageErrors=${errors.length}`);
  if (failed.length || errors.length) process.exitCode = 1;
} catch (e) {
  console.log('TEST_ERROR', e && e.stack || String(e));
  process.exitCode = 1;
} finally {
  await browser.close();
}
