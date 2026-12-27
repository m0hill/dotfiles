// What a module is made of. See AGENTS.md for how the parts are used.

import type { GenericSchema } from "valibot"

import type { Lifetime } from "./lib/lifetime.ts"

export type ModuleDefinition = {
  id: string
  name: string
  /** SF Symbol shown in the menu */
  symbol: string
  description: string
  enabledByDefault: boolean
  /** Waits for Accessibility access before starting */
  needsAccessibility?: boolean
  /** Called each time the module is turned on. What it creates must belong to the context's lifetime. */
  start(context: ModuleContext): ModuleMenu | void
}

/** What a running module shows in the menu, apart from its shortcuts */
export type ModuleMenu = {
  /** Short state shown beside the module's name */
  status?(): string | null
  menu?(): HSMenuItem[]
  /** Refreshes data the menu shows. The menu waits for it, briefly, before opening */
  prepareMenu?(): Promise<void>
}

/** Also the module's lifetime, which ends when the module is turned off. */
export type ModuleContext = Lifetime & {
  /** @param schema What a saved value has to be. The fallback is used if it isn't. */
  setting<T>(key: string, fallback: T, schema: GenericSchema<T>): Setting<T>
  /** A keyboard shortcut that can be changed from the menu */
  shortcut(spec: ShortcutSpec, action: () => void): void
  log(message: string): void
}

/** A saved value, or its fallback when nothing usable is saved */
export type Setting<T> = {
  value: T
  readonly isSaved: boolean
  reset(): void
}

export type Keys = { mods: string[]; key: string }

export type ShortcutSpec = {
  /** Stable name the keys are saved under */
  id: string
  title: string
  default: Keys
}
