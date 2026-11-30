export type Inbound = { id: number; at: number; text: string }

declare module 'claude-code' {
  interface PluginState {
    'session-send': { inbox: Shaped<Inbound[]> }
  }
}
