import { readContentDir } from '../scripts/lib/read-content.ts'
import { parseContentPack, type ContentPack } from '../src/content/load.ts'

let mini: ContentPack | undefined
export function miniPack(): ContentPack {
  mini ??= parseContentPack(readContentDir('tests/fixtures/mini-pack'))
  return mini
}
