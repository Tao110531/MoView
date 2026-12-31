import { SITE_URL, launchBrowser } from './_harness.mjs';

const url = SITE_URL;
const browser = await launchBrowser();

let failed = 0;
for (const viewport of [{ width: 390, height: 844, name: 'phone' }, { width: 768, height: 1024, name: 'tablet' }, { width: 1440, height: 1000, name: 'desktop' }]) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.setDefaultTimeout(120000);
  await context.route(/^https?:\/\//, route => route.abort());
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  const dbg = await page.evaluate(() => ({ ready: document.readyState, atomOptions: document.querySelectorAll('#atomMoleculeSelect option').length, eqPicks: document.querySelectorAll('#eqPicker .eq-pick').length, cards: document.querySelectorAll('#cards .card').length, fallback: !!window.MOL_FALLBACK, reactions: !!window.REACTIONS }));
  console.log('DBG', viewport.name, JSON.stringify(dbg), 'ERRORS', JSON.stringify(pageErrors));
  if (dbg.atomOptions !== 5 || dbg.eqPicks !== 7 || dbg.cards < 1) { failed++; await context.close(); continue; }
  const m = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      innerWidth: window.innerWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      atomLab: r('#atomLab'), atomCanvas: r('#atomViewer'), atomPanel: r('.atom-panel'),
      eqLab: r('#equationLab'), eqStage: r('#eqSvg'), eqStageScroll: r('.eq-canvas-scroll'), eqPicker: r('#eqPicker'), eqControls: r('.eq-controls'),
      topNavDisplay: getComputedStyle(q('.top-nav')).display,
      atomButtons: [...document.querySelectorAll('#atomLab button, #equationLab button')].map(el => ({ text: el.textContent.trim(), sw: el.scrollWidth, cw: el.clientWidth })),
      eqPickerScrollWidth: q('#eqPicker').scrollWidth, eqPickerClientWidth: q('#eqPicker').clientWidth
    };
  });
  const overflowX = m.docScrollWidth > m.innerWidth + 1 || m.bodyScrollWidth > m.innerWidth + 1;
  const controlsFit = !m.atomButtons.some(b => b.sw > b.cw + 1);
  const eqFits = m.eqStage.w <= m.eqStageScroll.w + 1;
  console.log(viewport.name, JSON.stringify({ ...m, overflowX, controlsFit, eqFits, pageErrors }));
  if (overflowX) failed++;
  if (!controlsFit) failed++;
  if (!eqFits) failed++;
  if (pageErrors.length) failed++;
  await context.close();
}
await browser.close();
console.log(failed ? `RESPONSIVE FAILED ${failed}` : 'RESPONSIVE OK');
process.exitCode = failed ? 1 : 0;
