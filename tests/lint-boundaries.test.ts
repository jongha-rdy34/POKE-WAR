import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint()

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath })
  return (result?.messages ?? []).map(m => m.ruleId ?? 'fatal')
}

describe('lint boundaries', () => {
  for (const dir of ['core', 'systems', 'ai']) {
    it(`blocks React/Pixi/DOM in src/${dir}`, async () => {
      const file = `src/${dir}/__probe__.ts`
      expect(await ruleIds("import { useState } from 'react'\nexport const x = useState\n", file)).toContain('no-restricted-imports')
      expect(await ruleIds("import { Application } from 'pixi.js'\nexport const x = Application\n", file)).toContain('no-restricted-imports')
      expect(await ruleIds('export const x = document.title\n', file)).toContain('no-restricted-globals')
    })
  }

  it('allows React in src/ui', async () => {
    expect(await ruleIds("import { useState } from 'react'\nexport const x = useState\n", 'src/ui/__probe__.ts')).not.toContain('no-restricted-imports')
  })

  it('bans Math.random everywhere', async () => {
    for (const file of ['src/core/__probe__.ts', 'src/ui/__probe__.ts', 'scripts/__probe__.ts']) {
      expect(await ruleIds('export const x = Math.random()\n', file)).toContain('no-restricted-properties')
    }
  })
})
