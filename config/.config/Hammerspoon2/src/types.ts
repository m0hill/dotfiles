import type { GenericSchema } from "valibot"

import type { Lifetime } from "./lib/lifetime.ts"

export type ModuleDefinition = {
  id: string
  name: string
  symbol: string
  description: string
  enabledByDefault: boolean
  needsAccessibility?: boolean
  start(context: ModuleContext): ModuleMenu | void
}

export type ModuleMenu = {
  status?(): string | null
  menu?(): HSMenuItem[]
  prepareMenu?(): Promise<void>
}

export type ModuleContext = Lifetime & {
  setting<T>(key: string, fallback: T, schema: GenericSchema<T>): Setting<T>
  shortcut(spec: ShortcutSpec, action: () => void): void
  log(message: string): void
}

export type Setting<T> = {
  value: T
  readonly isSaved: boolean
  reset(): void
}

export type Keys = { mods: string[]; key: string }

export type ShortcutSpec = {
  id: string
  title: string
  default: Keys
}
