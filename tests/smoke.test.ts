import { describe, expect, it } from 'vitest'
import { DISCLAIMER } from '../src/ui/disclaimer.ts'

describe('smoke', () => {
  it('shows the unofficial fan-game disclaimer', () => {
    expect(DISCLAIMER).toContain('비공식·비영리 팬게임')
    expect(DISCLAIMER).toContain('닌텐도·게임프리크·포켓몬컴퍼니와 무관')
  })
})
