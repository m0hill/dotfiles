// What is saved for each module: whether it is on, its shortcuts and its own settings.

import * as v from "valibot"

import type { Keys, ModuleDefinition, Setting } from "../types.ts"
import { STATE_DIR, ensurePrivateDir, readJSON, writeJSON } from "../lib/files.ts"

const DIR = `${STATE_DIR}/settings`

const RecordSchema = v.record(v.string(), v.unknown())
const KeysSchema = v.object({ mods: v.array(v.string()), key: v.string() })

export function loadSettings({ id, enabledByDefault }: ModuleDefinition) {
  ensurePrivateDir(STATE_DIR)
  ensurePrivateDir(DIR)
  const path = `${DIR}/${id}.json`
  const saved = readJSON(path)
  const data: Record<string, unknown> = v.is(RecordSchema, saved) ? saved : {}

  function section(name: string) {
    const existing = data[name]
    const values = v.is(RecordSchema, existing) ? existing : {}
    data[name] = values
    return values
  }
  const hotkeys = section("hotkeys")
  const settings = section("settings")

  function setting<T>(record: Record<string, unknown>, key: string, fallback: T, schema: v.GenericSchema<T>): Setting<T> {
    const existing = record[key]
    let current = v.is(schema, existing) ? existing : undefined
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
    enabled: setting(data, "enabled", enabledByDefault, v.boolean()),
    keys: (shortcut: string, fallback: Keys) => setting(hotkeys, shortcut, fallback, KeysSchema),
    setting: <T>(key: string, fallback: T, schema: v.GenericSchema<T>) => setting(settings, key, fallback, schema),
  }
}
