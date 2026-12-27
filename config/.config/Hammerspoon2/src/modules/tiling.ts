// Halves or full on the big screen, always full on the laptop.

import type { ModuleDefinition } from "../types.ts"

// Apps such as terminals snap to their own size increments, so frames only match approximately.
const TOLERANCE = 20
// Wait for a window to stop moving, and the mouse to be released, before making it full.
const SETTLE_SECONDS = 0.3
// macOS moves windows off a disconnected screen after it announces the change.
const SCREEN_CHANGE_SECONDS = 1

const SLOTS = ["full", "left", "right"] as const
type Slot = (typeof SLOTS)[number]

function screens() {
  const all = hs.screen.all()
  const area = (screen: HSScreen) => screen.fullFrame.w * screen.fullFrame.h
  const laptop = all.find((screen) => screen.name.startsWith("Built-in"))
  const [big] = all.filter((screen) => screen !== laptop).sort((a, b) => area(b) - area(a))
  return { laptop, big }
}

const isOn = (win: HSWindow, screen: HSScreen | undefined) => screen !== undefined && win.screen?.id === screen.id

const eligible = (win: HSWindow) =>
  win.isStandard && win.isVisible && !win.isMinimized && !win.isFullscreen && win.axElement().isAttributeSettable("AXSize")

function slotFrame(screen: HSScreen, slot: Slot) {
  const { x, y, w, h } = screen.frame
  const half = Math.floor(w / 2)
  if (slot === "left") return new HSRect(x, y, half, h)
  if (slot === "right") return new HSRect(x + half, y, w - half, h)
  return new HSRect(x, y, w, h)
}

const near = (a: HSRect | null, b: HSRect) =>
  a !== null && (["x", "y", "w", "h"] as const).every((side) => Math.abs(a[side] - b[side]) <= TOLERANCE)

export default {
  id: "tiling",
  name: "Tiling",
  symbol: "rectangle.split.2x1",
  description: "Halves or full on the big screen, always full on the laptop",
  enabledByDefault: true,
  needsAccessibility: true,
  start(context) {
    const filter = hs.windowfilter.create()
    if (!filter) throw new Error("Could not watch windows")
    const screenTimer = context.timer()
    const settling: Map<number, HSTimer> = new Map()
    const lastBigSlot: Map<number, Slot> = new Map()

    function place(win: HSWindow, screen: HSScreen, slot: Slot) {
      if (screen.id === screens().big?.id) lastBigSlot.set(win.id, slot)
      const target = slotFrame(screen, slot)
      if (near(win.frame, target)) return
      // Moving first keeps the source screen's size limits from clamping the new frame.
      if (!isOn(win, screen)) win.position = target.origin
      win.moveAndResize(target, 0)
    }

    function placeHalf(win: HSWindow, slot: Slot) {
      const { big } = screens()
      if (big && isOn(win, big)) place(win, big, slot)
    }

    function fillIfOnLaptop(win: HSWindow | null) {
      if (!win) return
      const { id } = win
      settling.get(id)?.stop()
      settling.set(
        id,
        hs.timer.doAfter(SETTLE_SECONDS, () => {
          settling.delete(id)
          if (Object.values(hs.eventtap.checkMouseButtons()).some(Boolean)) return fillIfOnLaptop(win)
          const { laptop } = screens()
          if (laptop && isOn(win, laptop) && eligible(win)) place(win, laptop, "full")
        }),
      )
    }

    function forget(win: HSWindow | null) {
      if (!win) return
      settling.get(win.id)?.stop()
      settling.delete(win.id)
      lastBigSlot.delete(win.id)
    }

    const fillLaptop = () => filter.windows().forEach(fillIfOnLaptop)

    context.onEnd(() => settling.forEach((timer) => timer.stop()))
    context.listen(filter, "windowCreated", fillIfOnLaptop)
    context.listen(filter, "windowMoved", fillIfOnLaptop)
    context.listen(filter, "windowUnminimized", fillIfOnLaptop)
    context.listen(filter, "windowDestroyed", forget)
    context.listen(hs.screen, "change", () => screenTimer.after(SCREEN_CHANGE_SECONDS, fillLaptop))
    fillLaptop()

    const shortcut = (id: string, title: string, key: string, action: (win: HSWindow) => void) =>
      context.shortcut({ id, title, default: { mods: ["ctrl", "alt"], key } }, () => {
        const win = hs.window.focusedWindow()
        if (win && eligible(win)) action(win)
      })

    shortcut("full", "Full", "return", (win) => {
      if (win.screen) place(win, win.screen, "full")
    })
    shortcut("left", "Big Screen, Left Half", "left", (win) => placeHalf(win, "left"))
    shortcut("right", "Big Screen, Right Half", "right", (win) => placeHalf(win, "right"))
    shortcut("up", "Move to Big Screen", "up", (win) => {
      const { laptop, big } = screens()
      if (big && isOn(win, laptop)) place(win, big, lastBigSlot.get(win.id) ?? "full")
    })
    shortcut("down", "Move to Laptop", "down", (win) => {
      const { laptop, big } = screens()
      if (!laptop || !big || !isOn(win, big)) return
      const slot = SLOTS.find((name) => near(win.frame, slotFrame(big, name)))
      if (slot) lastBigSlot.set(win.id, slot)
      place(win, laptop, "full")
    })
  },
} satisfies ModuleDefinition
