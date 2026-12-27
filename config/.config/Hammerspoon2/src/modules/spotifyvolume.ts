// Option + volume keys change Spotify's own volume.

import type { ModuleDefinition } from "../types.ts"
import { isNumber } from "../lib/check.ts"
import { hud } from "../lib/hud.ts"
import { notifyError } from "../lib/notify.ts"
import { isSpotifyRunning, tellSpotify } from "../lib/spotify.ts"

const STEP = 7
const DELTAS: Record<string, number> = { SOUND_UP: STEP, SOUND_DOWN: -STEP }

const volumeScript = (delta: number) => `
  set newVolume to (sound volume as integer) + (${delta})
  if newVolume < 0 then set newVolume to 0
  if newVolume > 100 then set newVolume to 100
  set sound volume to newVolume
  return newVolume`

export default {
  id: "spotifyvolume",
  name: "Spotify Volume",
  symbol: "speaker.wave.2",
  description: "Option + volume keys change Spotify’s own volume",
  enabledByDefault: true,
  needsAccessibility: true,
  start(context) {
    /** Keys whose release must be swallowed too */
    const held: Set<string> = new Set()
    let pending = 0
    let applying = false

    /** Holding the key down is faster than AppleScript, so presses add up while one change is applied. */
    async function applyPending() {
      if (applying) return
      applying = true
      try {
        while (pending !== 0) {
          const delta = pending
          pending = 0
          const volume = await tellSpotify(volumeScript(delta))
          if (!isNumber(volume)) throw new Error("Spotify did not say what its volume is")
          hud.show({
            title: `Spotify  ${volume}%`,
            symbol: volume === 0 ? "speaker.slash.fill" : volume < 50 ? "speaker.wave.1.fill" : "speaker.wave.3.fill",
            color: "#1DB954",
            level: volume / 100,
          })
        }
      } catch (error) {
        pending = 0
        notifyError("Could not change Spotify’s volume", error)
      } finally {
        applying = false
      }
    }

    function handle(event: HSEventTapEvent) {
      const { key, isDown } = event.systemKey ?? { key: "", isDown: false }
      const delta = DELTAS[key]
      if (!delta) return hs.eventtap.emit
      if (!isDown) return held.delete(key) ? hs.eventtap.consume : hs.eventtap.emit

      const { flags } = event
      const onlyOption = flags.includes("alt") && !["cmd", "ctrl", "shift"].some((mod) => flags.includes(mod))
      if (!onlyOption || !isSpotifyRunning()) return hs.eventtap.emit
      held.add(key)
      pending += delta
      void applyPending()
      return hs.eventtap.consume
    }

    context.watchEvents(["systemDefined"], handle)
  },
} satisfies ModuleDefinition
