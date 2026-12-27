// What is saved for each module: whether it is on, its shortcuts and its own settings.

import type { Keys, ModuleDefinition, Setting } from "../types.ts"
import { isArrayOf, isBoolean, isRecord, isShape, isString, type Check } from "../lib/check.ts"
import { STATE_DIR, ensurePrivateDir, readJSON, writeJSON } from "../lib/files.ts"

const DIR = `${STATE_DIR}/settings`

const isKeys = isShape({ mods: isArrayOf(isString), key: isString })

export function loadSettings({ id, enabledByDefault }: ModuleDefinition) {
  ensurePrivateDir(STATE_DIR)
  ensurePrivateDir(DIR)
  const path = `${DIR}/${id}.json`
  const saved = readJSON(path)
  const data: Record<string, unknown> = isRecord(saved) ? saved : {}

  function section(name: string) {
    const existing = data[name]
    const values = isRecord(existing) ? existing : {}
    data[name] = values
    return values
  }
  const hotkeys = section("hotkeys")
  const settings = section("settings")

  function setting<T>(record: Record<string, unknown>, key: string, fallback: T, check: Check<T>): Setting<T> {
    const existing = record[key]
    let current = check(existing) ? existing : undefined
    return {
      get value() {
        return current ?? fallback
      },
      set value(value: T) {
        current = value
        record[key] = value
        writeJSON(path, data)
      },
      get isSaved() {
        return current !== undefined
      },
      reset() {
        current = undefined
        delete record[key]
        writeJSON(path, data)
      },
    }
  }

  return {
    enabled: setting(data, "enabled", enabledByDefault, isBoolean),
    keys: (shortcut: string, fallback: Keys) => setting(hotkeys, shortcut, fallback, isKeys),
    setting: <T>(key: string, fallback: T, check: Check<T>) => setting(settings, key, fallback, check),
  }
}
