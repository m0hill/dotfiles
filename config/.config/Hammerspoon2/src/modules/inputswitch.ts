// Tap Globe to switch between English and Japanese.

import type { ModuleDefinition } from "../types.ts"
import { hud } from "../lib/hud.ts"
import type { Lifetime } from "../lib/lifetime.ts"
import { readPreference } from "../lib/macos.ts"
import { notify } from "../lib/notify.ts"

const VERIFY_SECONDS = 0.6
const MAX_TAP_SECONDS = 0.5

const ENGLISH = {
  id: "com.apple.keylayout.ABC",
  glyph: "A",
  title: "English",
  subtitle: "ABC",
  color: "#0A84FF",
}
const JAPANESE = {
  id: "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese.Katakana",
  glyph: "カ",
  title: "Japanese",
  subtitle: "Katakana",
  color: "#FF453A",
}

const isJapanese = () => (hs.keycodes.currentSourceID() ?? "").startsWith("com.apple.inputmethod.Kotoeri")

/** Runs `action` when Globe is pressed and released on its own. */
function onGlobeTap(lifetime: Lifetime, action: () => void) {
  let downAt: number | null = null
  /** Something else was pressed meanwhile, so this one was a normal modifier. */
  let used = false

  lifetime.watchEvents(
    ["flagsChanged", "keyDown", "systemDefined", "leftMouseDown", "rightMouseDown"],
    (event) => {
      if (event.name !== "flagsChanged") {
        // Media keys are system events, but not all system events are keys.
        if (event.name !== "systemDefined" || event.systemKey) used = true
        return undefined
      }
      const now = hs.timer.secondsSinceEpoch()
      const others = event.flags.some((flag) => flag !== "fn" && flag !== "capslock")
      if (event.flags.includes("fn")) {
        if (downAt === null) {
          downAt = now
          used = false
        }
        used ||= others
        return undefined
      }
      const tapped = downAt !== null && !used && !others && now - downAt <= MAX_TAP_SECONDS
      downAt = null
      // Act once the release has left the tap.
      if (tapped) hs.timer.doAfter(0, () => lifetime.isActive() && action())
      return undefined
    },
    { listenOnly: true },
  )
}

export default {
  id: "inputswitch",
  name: "Input Switch",
  symbol: "globe",
  description: "Tap Globe to switch between English and Japanese",
  enabledByDefault: true,
  needsAccessibility: true,
  start(context) {
    const verifyTimer = context.timer()

    function toggle() {
      const target = isJapanese() ? ENGLISH : JAPANESE
      // Switch before drawing, so the next key is already in the new language.
      hs.keycodes.setSourceID(target.id)
      hud.show(target)
      verifyTimer.after(VERIFY_SECONDS, () => {
        const current = hs.keycodes.currentSourceID()
        if (current === target.id) return
        context.log(`Input source stayed ${current}`)
        hud.warn("Didn’t switch", hs.eventtap.isSecureInputEnabled() ? "A password field blocks it" : `Still ${current}`)
      })
    }

    async function checkSystemGlobeAction() {
      const usage = await readPreference("com.apple.HIToolbox", "AppleFnUsageType")
      if (context.isActive() && usage !== "0") {
        notify("Input Switch", "macOS also handles Globe taps. In Keyboard settings, set “Press 🌐 key to” to Do Nothing.")
      }
    }

    onGlobeTap(context, toggle)
    void checkSystemGlobeAction()

    return {
      status: () => (isJapanese() ? JAPANESE.title : ENGLISH.title),
      menu: () => [
        {
          title: `Switch to ${isJapanese() ? ENGLISH.title : JAPANESE.title}`,
          fn: toggle,
        },
      ],
    }
  },
} satisfies ModuleDefinition
