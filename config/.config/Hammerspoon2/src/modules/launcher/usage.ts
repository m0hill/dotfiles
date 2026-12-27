// Counts how often things are chosen, so the most used can come first.

import type { ModuleContext } from "../../types.ts"
import { isNumber, isRecordOf, isShape, type Check } from "../../lib/check.ts"

const MAX_ENTRIES = 200

export type Usage = Record<string, { count: number; lastUsed: number }>

const isUsage: Check<Usage> = isRecordOf(isShape({ count: isNumber, lastUsed: isNumber }))

export function createUsage(context: ModuleContext, key: string) {
  const saved = context.setting(key, {}, isUsage)
  return {
    counts: () => saved.value,
    record(id: string) {
      const count = (saved.value[id]?.count ?? 0) + 1
      const entries = Object.entries({ ...saved.value, [id]: { count, lastUsed: Math.floor(Date.now() / 1000) } })
      entries.sort(([, a], [, b]) => b.lastUsed - a.lastUsed)
      saved.value = Object.fromEntries(entries.slice(0, MAX_ENTRIES))
    },
    reset: saved.reset,
  }
}
