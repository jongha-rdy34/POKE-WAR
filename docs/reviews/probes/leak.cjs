const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info','--js-flags=--expose-gc'] });
  const page = await browser.newPage({ viewport: {width:1366,height:900} });
  const warn=[]; page.on('console', m=>{ if(/context|WebGL/i.test(m.text()) && !/ReadPixels/.test(m.text())) warn.push(m.text().slice(0,140)) }); page.on('pageerror', e=>warn.push('ERR '+e.message));
  await page.goto('http://localhost:4173/?debug=battle');
  await page.locator('canvas').waitFor();
  const client = await page.context().newCDPSession(page);
  const heap = async () => { await page.evaluate(()=>window.gc && window.gc()); await client.send('HeapProfiler.collectGarbage'); const m = await client.send('Runtime.getHeapUsage'); return (m.usedSize/1048576).toFixed(1) };
  const stats = async () => page.evaluate(()=>({canvases: document.querySelectorAll('canvas').length}));
  console.log('start heap MB', await heap(), await stats());
  for (let i=1;i<=40;i++) {
    await page.getByRole('button', { name: '다른 전투' }).click();
    await page.locator('canvas').waitFor();
    await page.waitForTimeout(400);
    if (i%10===0) console.log('after', i, 'heap MB', await heap(), JSON.stringify(await stats()));
  }
  const objs = await client.send('Runtime.evaluate', { expression: 'void 0' });
  console.log('warnings', warn.length, [...new Set(warn)].slice(0,6));
  await browser.close();
})();
