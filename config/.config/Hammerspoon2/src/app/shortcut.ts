// A keyboard shortcut: its saved keys, its binding, and the menu for changing it.

import type { Keys, Setting, ShortcutSpec } from "../types.ts"
import { hud } from "../lib/hud.ts"
import { createLifetime, type Lifetime } from "../lib/lifetime.ts"

const SYMBOLS: Record<string, string> = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" }
const KEY_NAMES: Record<string, string> = {
  return: "↩",
  left: "←",
  right: "→",
  up: "↑",
  down: "↓",
  tab: "⇥",
  space: "Space",
  delete: "⌫",
  escape: "⎋",
}
const RECORD_SECONDS = 8

function format({ mods, key }: Keys) {
  const symbols = Object.keys(SYMBOLS).filter((mod) => mods.includes(mod))
  return symbols.map((mod) => SYMBOLS[mod]).join("") + (KEY_NAMES[key] ?? key.toUpperCase())
}

/** Ends the recording under way */
let cancelRecording = () => {}

/**
 * Waits for the user to press new keys. Escape, or not pressing any in time, cancels.
 * @param title What the shortcut is for
 * @param done Called unless it was cancelled
 */
function record(owner: Lifetime, title: string, done: (keys: Keys) => void) {
  cancelRecording()
  const recording = createLifetime()
  cancelRecording = owner.onEnd(recording.end)
  const prompt = {
    symbol: "keyboard",
    title: "Press a shortcut",
    subtitle: `${title} · Esc to cancel`,
    color: "#0A84FF",
    seconds: RECORD_SECONDS,
  }
  recording.onEnd(hud.hide)
  recording.timer().after(RECORD_SECONDS, cancelRecording)
  recording.watchEvents(["keyDown"], (event) => {
    const mods = Object.keys(SYMBOLS).filter((mod) => event.flags.includes(mod))
    const key = hs.keycodes.names[event.keyCode]
    if (key === "escape" && mods.length === 0) {
      cancelRecording()
    } else if (key && (mods.some((mod) => mod !== "shift") || /^f\d+$/.test(key))) {
      cancelRecording()
      done({ mods, key })
    } else {
      hud.show({ ...prompt, subtitle: "Include ⌘, ⌥ or ⌃" })
    }
    return hs.eventtap.consume
  })
  hud.show(prompt)
}

export type Shortcut = ReturnType<typeof createShortcut>

/** @param owner The module it belongs to, whose name is shown if another app has the keys */
export function createShortcut(
  owner: { name: string; lifetime: Lifetime },
  keys: Setting<Keys>,
  { title, default: standard }: ShortcutSpec,
  action: () => void,
) {
  let bound: HSHotkey | null = null

  function unbind() {
    bound?.destroy()
    bound = null
  }

  function bind() {
    unbind()
    bound = hs.hotkey.bind(keys.value.mods, keys.value.key, action)
    if (!bound) hud.warn(`${format(keys.value)} is taken`, `${owner.name} · ${title}`)
  }

  owner.lifetime.onEnd(unbind)
  bind()

  return {
    menuItem: (): HSMenuItem => ({
      title: `${title}   ${format(keys.value)}`,
      menu: [
        {
          title: "Record New Shortcut…",
          fn: () =>
            record(owner.lifetime, title, (recorded) => {
              keys.value = recorded
              hud.success(format(recorded), title)
              bind()
            }),
        },
        {
          title: `Reset to ${format(standard)}`,
          disabled: !keys.isSaved,
          fn() {
            keys.reset()
            bind()
          },
        },
      ],
    }),
  }
}
