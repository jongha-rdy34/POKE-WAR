const fs = require('fs'); fs.mkdirSync('review-shots', { recursive: true });
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: {width:1366,height:900}, deviceScaleFactor: 1 });
  await page.goto('http://localhost:4173/');
  await page.getByRole('radio', { name: /^관동/ }).check();
  await page.getByRole('radio', { name: /레드 \| 리프/ }).check();
  await page.getByRole('radio', { name: '파이리' }).check();
  await page.getByRole('button', { name: '게임 시작' }).click();
  await page.getByRole('button', { name: '모의 전투' }).click();
  await page.getByRole('button', { name: '전투 시작' }).click();
  await page.locator('[data-testid=battle-canvas] canvas').waitFor();
  await page.getByRole('button', { name: '일시정지' }).click();
  await page.waitForTimeout(2500);
  const box = await page.locator('canvas').boundingBox();
  await page.screenshot({ path: 'review-shots/zoom.png', clip: { x: box.x, y: box.y, width: box.width, height: 200 } });
  await browser.close();
})();
