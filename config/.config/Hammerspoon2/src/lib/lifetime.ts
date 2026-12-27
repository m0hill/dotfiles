// Hammerspoon keeps timers, taps and listeners running without a reference to them. A lifetime owns them instead, and
// releases them all when it ends.

export type Lifetime = ReturnType<typeof createLifetime>

/** A timer that is replaced each time it is set. */
export type Timer = {
  after(seconds: number, action: () => void): void
  every(seconds: number, action: () => void): void
  stop(): void
}

type Emitter<Event, Listener> = {
  on(event: Event, listener: Listener): unknown
  off(event: Event, listener: Listener): unknown
}

export function createLifetime() {
  const releases: Set<() => void> = new Set()
  let active = true

  /**
   * Runs `release` when the lifetime ends, or at once if it already has.
   * @returns Releases it early
   */
  function onEnd(release: () => void) {
    const once = () => {
      if (releases.delete(once)) release()
    }
    releases.add(once)
    if (!active) once()
    return once
  }

  return {
    /** False once it has ended. Check it after an `await`. */
    isActive: () => active,
    onEnd,
    timer(): Timer {
      let current: HSTimer | null = null
      const stop = () => {
        current?.stop()
        current = null
      }
      onEnd(stop)
      return {
        after(seconds, action) {
          stop()
          if (active) current = hs.timer.doAfter(seconds, action)
        },
        every(seconds, action) {
          stop()
          if (active) current = hs.timer.doEvery(seconds, action)
        },
        stop,
      }
    },
    listen<Event, Listener>(emitter: Emitter<Event, Listener>, event: Event, listener: Listener) {
      emitter.on(event, listener)
      return onEnd(() => emitter.off(event, listener))
    },
    /**
     * @param types Names from `hs.eventtap.eventTypes`
     * @param handler Returns `hs.eventtap.consume` to swallow the event, unless the tap only listens
     * @returns Stops watching
     */
    watchEvents(
      types: string[],
      handler: (event: HSEventTapEvent) => boolean | undefined,
      { listenOnly = false }: { listenOnly?: boolean } = {},
    ) {
      const codes = types.map((type) => hs.eventtap.eventTypes[type])
      const tap = hs.eventtap.addWatcher(codes, handler, listenOnly)
      if (!tap) throw new Error("Could not watch the keyboard. Check Accessibility access.")
      tap.start()
      return onEnd(() => hs.eventtap.removeWatcher(tap))
    },
    /** Releases everything, newest first, even if one of them fails. */
    end() {
      active = false
      const errors: unknown[] = []
      for (const release of [...releases].reverse()) {
        try {
          release()
        } catch (error) {
          errors.push(error)
        }
      }
      if (errors.length > 0) throw errors[0]
    },
  }
}
