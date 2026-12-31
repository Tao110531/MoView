import { SITE_URL, launchBrowser } from './_harness.mjs';
const browser = await launchBrowser();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.route(/^https?:\/\//, route => route.abort());
const page = await context.newPage();
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(SITE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForTimeout(1600);

const expected = [
  { labelPart: '乙醇', total: 9, picked: 6, remain: 'C₂O', count: 'C2,H6,O1' },
  { labelPart: '苯', total: 12, picked: 6, remain: 'C₆', count: 'C6,H6' },
  { labelPart: '葡萄糖', total: 24, picked: 12, remain: 'C₆O₆', count: 'C6,H12,O6' },
  { labelPart: '乙酸', total: 8, picked: 4, remain: 'C₂O₂', count: 'C2,H4,O2' },
  { labelPart: '甲醇', total: 6, picked: 4, remain: 'CO', count: 'C1,H4,O1' }
];
let fail = 0;
for (let i = 0; i < expected.length; i++) {
  await page.locator('#atomMoleculeSelect').selectOption(String(i));
  await page.waitForFunction((n) => document.getElementById('atomCountBadge').textContent.includes('共 ' + n + ' 个原子'), expected[i].total);
  await page.locator('#atomAllHydrogenBtn').click();
  const got = await page.evaluate(() => ({
    label: document.querySelector('#atomMoleculeSelect option:checked').textContent,
    badge: document.getElementById('atomCountBadge').textContent.trim(),
    picked: document.getElementById('atomSelectedCount').textContent.trim(),
    remain: document.getElementById('atomRemainFormula').textContent.trim(),
    chips: [...document.querySelectorAll('#atomElementChips .el-chip')].map(b => b.textContent.replace(/\s+/g, ' ').trim())
  }));
  const chipCounts = got.chips.map(t => t.replace(/\s+/g, '')).join(',');
  const ok = got.label.includes(expected[i].labelPart) && got.picked === String(expected[i].picked) && got.remain === expected[i].remain && chipCounts === expected[i].count;
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', JSON.stringify(got), 'chipsRaw=' + JSON.stringify(got.chips));
}
// Existing homomer search should still work offline with built-in candidates.
for (const q of ['C2H6O', 'C6H12O6']) {
  await page.locator('#q').fill(q);
  await page.locator('#q').press('Enter');
  await page.waitForTimeout(900);
  const result = await page.evaluate(() => ({
    q: document.getElementById('q').value,
    count: document.getElementById('countBadge').textContent.trim(),
    hint: document.getElementById('listHint').textContent.trim(),
    names: [...document.querySelectorAll('#cards .card')].map(c => c.textContent.replace(/\s+/g, ' ').trim().slice(0, 140))
  }));
  console.log('QUERY', q, JSON.stringify(result));
  if (q === 'C2H6O' && result.names.length < 2) fail++;
  if (q === 'C6H12O6' && result.names.length < 3) fail++;
}
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
console.log(fail ? `STATE CHECK FAILED ${fail}` : 'STATE CHECK OK');
process.exitCode = fail || errors.length ? 1 : 0;
