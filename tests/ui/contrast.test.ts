import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** WCAG relative luminance and contrast ratio of two #rrggbb colours. */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }

const css = readFileSync('src/ui/app.css', 'utf8').replaceAll('\r\n', '\n') // Codex #7-5: CRLF checkouts
const darkRoot = /prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/.exec(css)![1]!
const lightRoot = /^:root \{([^}]*)\}/m.exec(css)![1]!
const token = (block: string, name: string) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(block)![1]!
const text = (block: string, fallback: string) => /(?:^|;)\s*color: (#[0-9a-f]{6})/.exec(block)?.[1] ?? fallback

describe('8B surfaces keep text readable in both themes (Codex #5-4)', () => {
  for (const [theme, block] of [['light', lightRoot], ['dark', darkRoot]] as const) {
    it(`${theme}: body and muted text on training / wanted / highlight / soft surfaces ≥ 4.5:1`, () => {
      const fg = text(block, '#1d2330')
      const muted = token(block, 'muted')
      for (const bg of ['soft', 'train-bg', 'wanted-bg', 'hot-bg'].map(n => token(block, n))) {
        expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(muted, bg), `${muted} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
      expect(ratio(token(block, 'wanted-mark'), token(block, 'wanted-bg'))).toBeGreaterThanOrEqual(4.5)
      // Codex #6-7: notice / panel subtitles (muted) and positive income on the page and card backgrounds.
      const page = theme === 'light' ? '#eef1f5' : '#14171c'
      const card = theme === 'light' ? '#ffffff' : token(block, 'card')
      for (const bg of [page, card]) {
        expect(ratio(muted, bg), `muted on ${bg}`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(token(block, 'pos'), bg), `pos on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
    })
  }
})

it('no hard-coded grey text left (Codex #6-7)', () => {
  expect(css).not.toMatch(/color: #5a6272/)
})

it('the settings dark theme matches the system dark theme rule for rule (playtest-4 U1)', () => {
  const media = /@media \(prefers-color-scheme: dark\) \{\n([\s\S]*?)\n\}\n/.exec(css)![1]!.split('\n').map(l => l.trim().replaceAll(':root:not([data-theme="light"])', 'ROOT')).filter(Boolean)
  const explicit = css.split('\n').filter(l => l.startsWith(':root[data-theme="dark"]')).map(l => l.trim().replaceAll(':root[data-theme="dark"]', 'ROOT'))
  expect(explicit).toEqual(media.filter(l => l.startsWith('ROOT')))
})

it('the chosen battle role is filled with the accent in both themes and its text is readable (playtest-5 B1)', () => {
  expect(css).toMatch(/\.role-btn\.on \{ background: var\(--accent\); border-color: var\(--accent\); color: #fff;/)
  const accent = token(lightRoot, 'accent')
  expect(ratio('#ffffff', accent)).toBeGreaterThanOrEqual(4.5)
  // The fill also stands apart from the dark card it sits on.
  expect(ratio(accent, token(darkRoot, 'card'))).toBeGreaterThanOrEqual(2)
})
