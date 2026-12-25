import type { OfficeConfig } from '../types'

export const DEFAULT_CONFIG: OfficeConfig
export const ROOMS: Record<string, string>
export function mergeConfig(...layers: unknown[]): OfficeConfig
