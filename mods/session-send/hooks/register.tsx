import { atom, read, update } from 'claude-code'
import type { EngineInterface, McpToolResult, Register } from 'claude-code'

import type { Inbound } from '../types'

const REMOTE = 'claude-code-remote'
const inbox = atom({ plugin: 'session-send', key: 'inbox' } as const, [], { shape: 'inbox-1' })

type Remote = { id: string; title: string }

// `/send 개발 "기획안 확인해줘"` → ['개발', '기획안 확인해줘']. A quoted name may hold spaces.
export function parseArgs(raw: string): { name: string; text: string } | null {
  const s = raw.trim()
  const m = s.match(/^"([^"]+)"\s+([\s\S]+)$/) ?? s.match(/^(\S+)\s+([\s\S]+)$/)
  if (!m || !m[1] || !m[2]) return null
  const name = m[1]
  let text = m[2].trim()
  if (text.length >= 2 && /^["'].*["']$/s.test(text) && text[0] === text[text.length - 1]) text = text.slice(1, -1)
  return text ? { name, text } : null
}

function textOf(r: McpToolResult): string {
  return r.content.map(b => (b.type === 'text' ? b.text : '')).join('\n')
}

// The remote server wraps its JSON in a tag and nests it under `ccr`.
export function jsonOf(text: string): any {
  const a = text.indexOf('{"')
  const b = text.lastIndexOf('}')
  if (a < 0 || b < a) throw new Error(text.slice(0, 200))
  const j = JSON.parse(text.slice(a, b + 1))
  return j && typeof j === 'object' && 'ccr' in j ? j.ccr : j
}

// Cloud sessions of this account, through the remote-session MCP server.
async function remoteSessions($: EngineInterface): Promise<Remote[]> {
  const r: McpToolResult = await $.mcp.call(REMOTE, 'list_sessions', { mine: true, limit: 100 })
  if (r.isError) throw new Error(textOf(r))
  const body = jsonOf(textOf(r))
  const rows: any[] = Array.isArray(body) ? body : body.data ?? body.sessions ?? []
  return rows
    .filter(x => !/ARCHIVED/i.test(String(x.session_status ?? '')))
    .map(x => ({ id: String(x.id), title: String(x.title ?? '') }))
}

export function pick(list: Remote[], name: string, selfId?: string): Remote[] {
  const q = name.toLowerCase()
  const others = list.filter(x => x.id !== selfId)
  const exact = others.filter(x => x.title.toLowerCase() === q || x.id === name)
  return exact.length ? exact : others.filter(x => x.title.toLowerCase().includes(q))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'send',
      description: '다른 Claude Code 세션에 메시지 보내기: /send [세션 이름] [내용]  (인자 없이 /send → 세션 목록)',
      argumentHint: '[세션 이름] [보낼 내용]',
    })
    await $.command.register({ name: 'inbox', description: '다른 세션에서 받은 메시지 알림 비우기' })
    return next(e)
  })

  on('command.run', { command: 'inbox' }, async $ => {
    await update($, inbox, () => [])
    return { text: '받은 메시지 알림을 비웠습니다.' }
  })

  on('command.run', { command: 'send' }, async ($, e) => {
    let self: { id?: string; title?: string } = {}
    try {
      const me = await $.mcp.call(REMOTE, 'get_session', {})
      if (!me.isError) {
        const j = jsonOf(textOf(me))
        self = { id: j.id, title: j.title }
      }
    } catch {}

    const args = parseArgs(e.args)
    if (!args) {
      let listing = ''
      try {
        const list = (await remoteSessions($)).filter(x => x.id !== self.id)
        listing = list.map(x => `  • ${x.title || '(제목 없음)'}  ${x.id}`).join('\n')
      } catch (err) {
        listing = `  (세션 목록을 불러오지 못했습니다: ${String(err).slice(0, 200)})`
      }
      return { text: `사용법: /send [세션 이름] [보낼 내용]\n예: /send 개발 "기획안.md 확인하고 그대로 페이지 만들어줘"\n\n보낼 수 있는 세션:\n${listing || '  (없음)'}` }
    }

    const sender = self.title ? `「${self.title}」 세션` : '다른 세션'
    const body = `[/send · ${sender}에서 보낸 메시지]\n${args.text}`

    // 1) Cloud sessions: resolve the title, then send through the remote-session server.
    try {
      const hits = pick(await remoteSessions($), args.name, self.id)
      if (hits.length > 1) {
        return { text: `"${args.name}"에 해당하는 세션이 여러 개입니다. 더 정확한 이름이나 ID를 써 주세요:\n${hits.map(h => `  • ${h.title}  ${h.id}`).join('\n')}`, exitCode: 1 }
      }
      const hit = hits[0]
      if (hit) {
        const r = await $.mcp.call(REMOTE, 'send_message', { session_id: hit.id, message: body })
        if (r.isError) return { text: `전송 실패 (${hit.title}): ${textOf(r).slice(0, 500)}`, exitCode: 1 }
        $.ui.toast(`📨 「${hit.title}」에 전송됨`)
        return { text: `📨 「${hit.title}」(${hit.id}) 세션에 전송했습니다:\n${args.text}` }
      }
    } catch {}

    // 2) Local / same-machine sessions and agents, as ListAgents names them.
    const sent = await $.session.send({ to: args.name, text: body })
    if (sent.isDelivered) {
      $.ui.toast(`📨 「${args.name}」에 전송됨`)
      return { text: `📨 「${args.name}」 세션에 전송했습니다:\n${args.text}` }
    }
    return { text: `「${args.name}」 세션을 찾지 못했거나 전송하지 못했습니다: ${sent.reason}\n/send 만 입력하면 세션 목록을 볼 수 있습니다.`, exitCode: 1 }
  })

  // Incoming: keep it for the model as usual, and pin a notice above the prompt.
  on('session.receive', async ($, e, next) => {
    const k = e.origin.kind
    const isPeer = k === 'peer' || k === 'peer-send-message' || k === 'coordinator' || k === 'projects-relay' || e.text.includes('[/send ·')
    if (isPeer && !e.agentId) {
      const at = await $.clock.now()
      const item: Inbound = { id: at, at, text: e.text.replace(/\s+/g, ' ').trim().slice(0, 300) }
      await update($, inbox, list => [...list, item].slice(-5))
      $.ui.toast(`📩 다른 세션에서 메시지: ${item.text.slice(0, 80)}`)
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, inbox)
    if (e.props.hasSurvey || list.length === 0) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const shown = list.slice(-3)
    return (
      <Box flexDirection="column" borderStyle="round" paddingX={1}>
        <Text bold>📩 다른 세션에서 온 메시지 ({list.length})</Text>
        {shown.map(m => (
          <Box key={`m${m.id}`}>
            <Text>{m.text.length > 160 ? `${m.text.slice(0, 160)}…` : m.text} </Text>
            <Button key={`x${m.id}`} label="확인" onPress={() => update($, inbox, l => l.filter(x => x.id !== m.id))} />
          </Box>
        ))}
        {list.length > 1 && <Button key="clear" label="모두 지우기" onPress={() => update($, inbox, () => [])} />}
      </Box>
    )
  })
}
