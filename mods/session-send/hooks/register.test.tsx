import { expect, test } from 'claude-code/testing'

import { jsonOf, parseArgs, pick } from './register'

test('parses name and quoted message', async () => {
  expect(parseArgs('개발 "기획안.md 확인하고 그대로 페이지 만들어줘"')).toEqual({ name: '개발', text: '기획안.md 확인하고 그대로 페이지 만들어줘' })
  expect(parseArgs('"코드 리뷰" 확인 부탁')).toEqual({ name: '코드 리뷰', text: '확인 부탁' })
  expect(parseArgs('개발')).toBeNull()
  expect(parseArgs('')).toBeNull()
})

test('matches exact title first, then substring, never self', async () => {
  const list = [
    { id: 's1', title: '개발' },
    { id: 's2', title: '개발-리뷰' },
    { id: 's3', title: 'head' },
  ]
  expect(pick(list, '개발').map(x => x.id)).toEqual(['s1'])
  expect(pick(list, '리뷰').map(x => x.id)).toEqual(['s2'])
  expect(pick(list, 'head', 's3')).toEqual([])
})

test('a peer message shows a band above the prompt and still reaches the model', async ($, on) => {
  let reached = ''
  on('session.receive', (_, e) => {
    reached = e.text
    return { text: e.text }
  })
  on('clock.now', () => ({ value: 1000 }))
  await $.session.receive({ origin: { kind: 'peer' }, text: '[/send · 「개발」 세션에서 보낸 메시지]\n완료했습니다' })
  expect(reached).toContain('완료했습니다')

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ plugin: 'session-send', surface, component: 'AbovePrompt', props: {} as never })
    expect(JSON.stringify(await ui.find({ type: 'Text' }))).toContain('다른 세션에서 온 메시지')
    await ui.unmount()
  }
})

test('unwraps the remote server envelope', async () => {
  const raw = '<other-session nonce="n">\n note {x}\n    {"ccr":{"data":[{"id":"s1","title":"개발"}]}}\n</other-session nonce="n">'
  expect(jsonOf(raw).data[0].title).toBe('개발')
})
