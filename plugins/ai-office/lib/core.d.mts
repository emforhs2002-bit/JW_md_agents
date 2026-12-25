import type { OfficeConfig, OfficeEvent, OfficeState } from '../types'

export function normalizePath(path: string): string
export function findRoot(cwd: string, exists: (path: string) => boolean | Promise<boolean>): Promise<string>
export function projectKey(root: string): string
export function parseEvents(text: string): OfficeEvent[]
export function reduce(events: OfficeEvent[], config: OfficeConfig, now?: number): OfficeState
export function clip(text: unknown, max: number): string
export function duration(ms: number): string
