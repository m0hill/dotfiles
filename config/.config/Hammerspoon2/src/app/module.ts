// A module that can be turned on and off. It looks after itself, so nothing has to manage the modules together.

import type { ModuleDefinition, ModuleMenu } from "../types.ts"
import { loadSettings } from "./settings.ts"
import { createShortcut, type Shortcut } from "./shortcut.ts"
import { createLifetime } from "../lib/lifetime.ts"
import { notifyError } from "../lib/notify.ts"

const ACCESS_CHECK_SECONDS = 2

export type Module = ReturnType<typeof createModule>

export function createModule(definition: ModuleDefinition) {
  const { id, name, symbol, description } = definition
  const settings = loadSettings(definition)
  let lifetime = createLifetime()
  /** What it shows in the menu, or null while it isn't running */
  let running: (ModuleMenu & { shortcuts: Shortcut[] }) | null = null

  function run() {
    const shortcuts: Shortcut[] = []
    try {
      const menu = definition.start({
        ...lifetime,
        setting: settings.setting,
        shortcut(spec, action) {
          shortcuts.push(createShortcut({ name, lifetime }, settings.keys(spec.id, spec.default), spec, action))
        },
        log: (message) => console.log(`[${id}] ${message}`),
      })
      running = { ...menu, shortcuts }
    } catch (error) {
      stop()
      notifyError(`${name} could not start`, error)
    }
  }

  function start() {
    lifetime = createLifetime()
    const hasAccess = () => !definition.needsAccessibility || hs.permissions.checkAccessibility()
    if (hasAccess()) return run()
    const timer = lifetime.timer()
    timer.every(ACCESS_CHECK_SECONDS, () => {
      if (!hasAccess()) return
      timer.stop()
      run()
    })
  }

  function stop() {
    running = null
    try {
      lifetime.end()
    } catch (error) {
      notifyError(`${name} did not stop cleanly`, error)
    }
  }

  if (settings.enabled.value) start()

  return {
    id,
    name,
    symbol,
    description,
    get running() {
      return running
    },
    get enabled() {
      return settings.enabled.value
    },
    toggle() {
      settings.enabled.value = !settings.enabled.value
      if (settings.enabled.value) start()
      else stop()
    },
    stop,
  }
}
