const fs = require('fs'); fs.mkdirSync('review-shots', { recursive: true });
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const vp of [{width:1366,height:768},{width:1280,height:720},{width:1920,height:1080},{width:390,height:844}]) {
    const page = await browser.newPage({ viewport: vp });
    const msgs=[]; page.on('console', m=>msgs.push(m.type()+': '+m.text())); page.on('pageerror', e=>msgs.push('pageerror '+e.message));
    const reqs=[]; page.on('requestfinished', r=>{ if(r.url().includes('sprites')) reqs.push(r.url()) });
    await page.goto('http://localhost:4173/');
    await page.getByRole('radio', { name: /^관동/ }).check();
    await page.getByRole('radio', { name: /레드 \| 리프/ }).check();
    await page.getByRole('radio', { name: '파이리' }).check();
    await page.getByRole('button', { name: '게임 시작' }).click();
    await page.getByRole('button', { name: '모의 전투' }).click();
    await page.getByRole('button', { name: '전투 시작' }).click();
    await page.locator('[data-testid=battle-canvas] canvas').waitFor();
    await page.waitForTimeout(3000);
    const tag = `${vp.width}x${vp.height}`;
    await page.screenshot({ path: `review-shots/battle-${tag}.png` });
    const m = await page.evaluate(() => { const c=document.querySelector('canvas'); const r=c.getBoundingClientRect(); const ctl=document.querySelector('.battle-controls').getBoundingClientRect(); return {canvasW:c.width,canvasH:c.height,cssTop:r.top,cssBottom:r.bottom,ctlBottom:ctl.bottom,innerH:innerHeight,innerW:innerWidth,docW:document.documentElement.scrollWidth}; });
    console.log(tag, JSON.stringify(m), 'sprites:', reqs.length, reqs.join(' '), msgs.slice(0,5));
    await page.close();
  }
  await browser.close();
})();
