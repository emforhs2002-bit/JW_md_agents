export type OfficeEmployee = {
  id: string
  name: string
  engine: string
  engineLabel: string
  room: string
  status: string
  activity: string
  since: number
  standIn: string | null
}

export type OfficeMessage = { id: string; at: number; from: string; to?: string; text?: string; kind?: string }

export type OfficeEvent = { v: number; type: string; from: string; at: number }

export type OfficeConfig = { employees: { id: string; name: string }[]; departments: { id: string; name: string; goal?: string }[] }

export type OfficeState = {
  employees: OfficeEmployee[]
  working: number
  jobs: { id: string; title?: string; state?: string; verdict?: string; files?: unknown[] }[]
  messages: OfficeMessage[]
}

export type OfficeView = {
  project: string
  departments: { id: string; name: string }[]
  employees: OfficeEmployee[]
  working: number
  waiting: number
  messages: OfficeMessage[]
  now: number
}

declare module 'claude-code' {
  interface PluginState {
    'ai-office': { view: Shaped<OfficeView | null>; isOpen: boolean }
  }
}
