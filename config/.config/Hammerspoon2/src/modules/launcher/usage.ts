// Counts how often things are chosen, so the most used can come first.

import * as v from "valibot"

import type { ModuleContext } from "../../types.ts"

const MAX_ENTRIES = 200

const UsageSchema = v.record(v.string(), v.object({ count: v.number(), lastUsed: v.number() }))
export type Usage = v.InferOutput<typeof UsageSchema>

export function createUsage(context: ModuleContext, key: string) {
  const saved = context.setting(key, {}, UsageSchema)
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
