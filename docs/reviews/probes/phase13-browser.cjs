/**
 * Phase 13 리뷰 브라우저 프로브 (Playwright, Linux Chromium).
 *   npm run build && npx vite preview --port 4173 &   그다음   node docs/reviews/probes/phase13-browser.cjs
 * A. 4배속 전투 낭독 영역: 갱신 횟수, 버려진 줄 수 (?debug=battle&legend=regice)
 * B. 이상한 사탕 수량 선택: 키보드만으로 열고 쓰기, 포커스 위치
 * C. 조작된 다시보기(replay) 세이브: 경위 → 전투 다시보기 클릭 결과
 * D. 소리: 첫 입력 전 재생 없음, 건너뛰기에서 울음소리 정지, 오디오 404, localStorage 예외
 */
const { chromium } = require('playwright')
const fs = require('fs')
const BASE = process.env.BASE ?? 'http://localhost:4173'
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required']
// HTMLMediaElement.play/pause를 기록한다(소리는 나지 않아도 호출 여부를 본다).
const AUDIO_SPY = () => {
  window.__media = []
  const P = HTMLMediaElement.prototype
  const play = P.play, pause = P.pause
  P.play = function () { window.__media.push({ op: 'play', src: this.src.split('/assets/audio/')[1], t: Math.round(performance.now()), active: navigator.userActivation?.hasBeenActive }); return play.call(this) }
  P.pause = function () { window.__media.push({ op: 'pause', src: this.src.split('/assets/audio/')[1], t: Math.round(performance.now()) }); return pause.call(this) }
}
const save7 = () => {
  const s = JSON.parse(fs.readFileSync('docs/bugs/playtest7-kanto-y3m7.json', 'utf8'))
  return s
}
const withReplay = (s, species = 'lugia') => {
  const side = (faction, tactic, sp, level, x) => ({ faction, commander: null, tactic, modifiers: { damageDealt: 1, damageTaken: 1 }, units: [{ pokemonId: `${faction}-1`, species: sp, level, hp: 200, role: 'assault', cell: { x, y: 3 } }] })
  s.log.find(e => e.type === 'invasion' && e.nodeId === 'saffron-city').replay = { setup: { kind: 'war', attacker: side('johto', 'aggressive', species, 70, 1), defender: side('kanto', 'defensive', 'charizard', 55, 10) }, rng: [1, 2, 3, 4] }
  return s
}
// playwright.config.ts와 같이 튜토리얼은 본 것으로, 타이틀은 끈 상태로 시작한다.
const STATE = { storageState: { cookies: [], origins: [{ origin: BASE, localStorage: [{ name: 'poke-war:tutorial-seen', value: '1' }, { name: 'poke-war:title', value: 'off' }] }] } }
const load = async (page, obj) => page.locator('input[type=file]').setInputFiles({ name: 's.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) })

;(async () => {
  // 프로젝트 playwright.config.ts와 같이, 사전 설치된 Chromium이 있으면 그것을 쓴다.
  const exe = fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {}
  const browser = await chromium.launch({ args: ARGS, ...exe })

  // A
  {
    const page = await (await browser.newContext(STATE)).newPage()
    await page.goto(`${BASE}/?debug=battle&legend=regice`)
    await page.locator('canvas').waitFor({ timeout: 30000 })
    await page.evaluate(() => {
      window.__said = []
      const el = document.querySelector('[data-testid=battle-announce]')
      new MutationObserver(() => window.__said.push({ t: Math.round(performance.now()), text: el.textContent })).observe(el, { childList: true, characterData: true, subtree: true })
    })
    await page.getByRole('button', { name: '4x' }).click()
    await page.getByTestId('battle-finished').waitFor({ timeout: 90000 })
    const said = await page.evaluate(() => window.__said)
    const lines = said.flatMap(s => (s.text ? s.text.split('. ') : []))
    const span = said.length > 1 ? (said.at(-1).t - said[0].t) / 1000 : 0
    const maxPerSec = Math.max(0, ...said.map(a => said.filter(b => b.t >= a.t && b.t < a.t + 1000).length))
    console.log(`A) 4x: live-region updates ${said.length} over ${span.toFixed(1)}s (max ${maxPerSec}/s), lines read ${lines.length}; sample: ${JSON.stringify(said.slice(0, 3).map(s => s.text))}`)
    await page.close()
  }

  // B
  {
    const page = await (await browser.newContext(STATE)).newPage()
    await page.goto(BASE)
    const s = save7(); s.status = 'playing'; s.result = null; for (const f of s.factions) f.defeated = false
    await load(page, s)
    await page.getByRole('tab', { name: '포켓몬·부대' }).click()
    const card = page.locator('.mon-cards > li').last()
    const btn = card.getByRole('button', { name: /이상한사탕 사용$/ })
    await btn.focus()
    await page.keyboard.press('Enter')
    const afterOpen = await page.evaluate(() => document.activeElement === document.body ? 'BODY' : `${document.activeElement.tagName} ${document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent.slice(0, 20)}`)
    await page.keyboard.press('Escape')
    const pickerAfterEsc = await card.getByRole('group', { name: /이상한사탕 개수/ }).count()
    // 수량 입력은 Tab으로 들어가서 숫자 입력
    if (pickerAfterEsc === 0) { await btn.focus(); await page.keyboard.press('Enter') }
    const input = card.getByRole('spinbutton', { name: '사용할 개수' })
    await input.focus(); await page.keyboard.press('ArrowUp')
    const value = await input.inputValue()
    await card.getByRole('button', { name: /개 사용$/ }).focus()
    await page.keyboard.press('Enter')
    const afterUse = await page.evaluate(() => document.activeElement === document.body ? 'BODY' : document.activeElement.tagName)
    console.log(`B) picker: focus after opening = ${afterOpen}; Esc closes it: ${pickerAfterEsc === 0}; ArrowUp on input → ${value}; focus after "N개 사용" = ${afterUse}`)
    await page.close()
  }

  // C
  {
    const page = await (await browser.newContext(STATE)).newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message.slice(0, 100)))
    await page.goto(BASE)
    await load(page, withReplay(save7(), 'missingno'))
    const loadedMsg = await page.locator('.save-warning, [role=alert]').allTextContents()
    await page.getByRole('button', { name: '경위 보기' }).click()
    await page.getByRole('button', { name: '전투 다시보기' }).first().click()
    await page.waitForTimeout(1000)
    const bodyText = (await page.locator('body').innerText()).slice(0, 80).replace(/\n/g, ' ')
    const mainCount = await page.locator('main').count()
    console.log(`C) tampered replay (species "missingno"): load messages ${JSON.stringify(loadedMsg)}; after click: pageerrors ${JSON.stringify(errors)}; <main> ${mainCount}; body "${bodyText}"`)
    await page.close()
  }

  // D
  {
    const ctx = await browser.newContext(STATE)
    await ctx.addInitScript(AUDIO_SPY)
    const page = await ctx.newPage()
    const audioReq = []
    page.on('request', r => { if (r.url().includes('/assets/audio/')) audioReq.push(r.url().split('/assets/audio/')[1]) })
    await page.goto(BASE)
    await load(page, withReplay(save7()))
    await page.waitForTimeout(500)
    const before = await page.evaluate(() => window.__media.length)
    const reqBefore = audioReq.length
    await page.getByRole('button', { name: '경위 보기' }).click()
    await page.getByRole('button', { name: '전투 다시보기' }).first().click()
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: '4x' }).click()
    await page.waitForTimeout(3000)
    const mid = await page.evaluate(() => window.__media.slice())
    await page.getByRole('button', { name: '건너뛰기' }).click()
    await page.waitForTimeout(500)
    const all = await page.evaluate(() => window.__media)
    const afterSkip = all.slice(mid.length)
    console.log(`D1) before any gesture: play() calls ${before}, audio requests ${reqBefore}`)
    console.log(`D2) replay: ${JSON.stringify(mid.map(m => `${m.op}:${m.src}`))}`)
    console.log(`D3) after skip: ${JSON.stringify(afterSkip.map(m => `${m.op}:${m.src}`))}; requests ${JSON.stringify(audioReq)}`)
    await ctx.close()
  }
  {
    // 오디오 파일 404 + localStorage 예외
    // storage가 예외를 던지므로 튜토리얼 기록도 못 읽는다: 튜토리얼이 뜨면 닫는다.
    const ctx = await browser.newContext()
    await ctx.addInitScript(() => {
      for (const k of ['getItem', 'setItem', 'removeItem']) Storage.prototype[k] = () => { throw new DOMException('denied', 'SecurityError') }
    })
    await ctx.route('**/assets/audio/**', r => r.fulfill({ status: 404, body: '' }))
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message.slice(0, 100)))
    await page.goto(BASE)
    await page.waitForTimeout(800)
    await page.keyboard.press('Enter') // 타이틀 화면을 넘긴다(저장소를 못 읽어 타이틀이 켜진 채로 뜬다)
    await page.getByRole('button', { name: '⚙️ 설정' }).click()
    const panel = page.getByRole('group', { name: '설정' })
    await panel.getByRole('checkbox', { name: '배경 음악' }).uncheck()
    const unchecked = !(await panel.getByRole('checkbox', { name: '배경 음악' }).isChecked())
    await panel.getByRole('checkbox', { name: '배경 음악' }).check()
    await page.keyboard.press('Escape')
    await load(page, withReplay(save7()))
    await page.waitForTimeout(800)
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape') // 첫 게임 튜토리얼
    await page.getByRole('button', { name: '경위 보기' }).click()
    await page.getByRole('button', { name: '전투 다시보기' }).first().click()
    await page.getByRole('button', { name: '4x' }).click()
    await page.waitForTimeout(2500)
    await page.getByRole('button', { name: '건너뛰기' }).click()
    await page.waitForTimeout(500)
    console.log(`D4) storage throws + audio 404: toggle works ${unchecked}; replay reached the map again: ${await page.locator('.turn-bar').count() > 0}; pageerrors ${JSON.stringify(errors)}`)
    await ctx.close()
  }
  await browser.close()
})()
