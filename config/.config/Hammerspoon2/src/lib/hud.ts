// One heads-up display shared by every module, for feedback that doesn't belong in Notification Center.

import { screenFrame } from "./macos.ts"

/**
 * `glyph` (a character) or `symbol` (an SF Symbol) fills the badge. `level`, from 0 to 1, draws a bar in
 * place of the subtitle. `seconds: null` keeps the HUD up until hide().
 */
export type HUDView = {
  title: string
  subtitle?: string
  color?: string
  glyph?: string
  symbol?: string
  level?: number
  pulse?: boolean
  seconds?: number | null
}

const HEIGHT = 76
const MARGIN = 28 // room for the shadow
const BADGE = 24 // radius
const TEXT_X = MARGIN + 16 + BADGE * 2 + 14
const MIN_WIDTH = 230
const MAX_WIDTH = 460
const DEFAULT_SECONDS = 1.2
const PULSE_SECONDS = 0.8

const TITLE = { textSize: 19, textWeight: "semibold" } as const
const SUBTITLE = { textSize: 13, textWeight: "regular" } as const

// Element positions in the canvas
const PULSE = 1

let canvas: HSCanvas | null = null
let hideTimer: HSTimer | null = null
let pulseID = 0

const symbols: Map<string, HSImage | null> = new Map()

/** Symbols are drawn as templates, which a canvas can't tint, so render each one in white once. */
function whiteSymbol(name: string) {
  const cached = symbols.get(name)
  if (cached !== undefined) return cached
  const image = HSImage.fromSymbol(name)
  let rendered = null
  if (image) {
    const scale = 4
    const size = 26 * scale
    const stencil = hs.canvas.create({ x: 0, y: 0, w: size, h: size })
    stencil.appendElements([
      { type: "image", image, imageScaling: "scaleProportionally" },
      {
        type: "rectangle",
        action: "fill",
        fillColor: { white: 1 },
        compositeRule: "sourceIn",
      },
    ])
    rendered = stencil.imageFromCanvas()
    stencil.destroy()
  }
  symbols.set(name, rendered)
  return rendered
}

function layout(view: HUDView, measure: HSCanvas) {
  const widthOf = (style: typeof TITLE | typeof SUBTITLE, text: string) => {
    const size = measure.minimumTextSize(style, text)
    return "w" in size ? size.w : 0
  }
  const textWidth = Math.max(widthOf(TITLE, view.title), view.subtitle ? widthOf(SUBTITLE, view.subtitle) : 0)
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil(textWidth) + TEXT_X - MARGIN + 24))
  const textW = width + MARGIN - TEXT_X - 18
  const middle = MARGIN + HEIGHT / 2
  const color = view.color ?? "#8E8E93"
  const badge = { x: MARGIN + 16 + BADGE, y: middle }
  const oneLine = !view.subtitle && view.level === undefined

  const elements: HSCanvasElement[] = [
    {
      type: "rectangle",
      frame: { x: MARGIN, y: MARGIN, w: width, h: HEIGHT },
      roundedRectRadii: 24,
      fillColor: { white: 0.11, alpha: 0.94 },
      strokeColor: { white: 1, alpha: 0.13 },
      strokeWidth: 1,
      withShadow: true,
      shadow: {
        blurRadius: 20,
        color: { white: 0, alpha: 0.4 },
        offset: { x: 0, y: 6 },
      },
    },
    {
      type: "circle",
      action: "fill",
      center: badge,
      radius: BADGE,
      fillColor: { hex: color, alpha: 0.35 },
    },
    {
      type: "circle",
      action: "fill",
      center: badge,
      radius: view.pulse ? BADGE - 5 : BADGE,
      fillColor: color,
    },
    {
      type: "text",
      ...TITLE,
      text: view.title,
      textColor: { white: 1 },
      textLineBreak: "truncateTail",
      frame: {
        x: TEXT_X,
        y: oneLine ? middle - 12 : middle - 23,
        w: textW,
        h: 25,
      },
    },
  ]
  const image = view.symbol ? whiteSymbol(view.symbol) : null
  if (image) {
    elements.push({
      type: "image",
      image,
      frame: { x: badge.x - 13, y: badge.y - 13, w: 26, h: 26 },
    })
  } else if (view.glyph) {
    elements.push({
      type: "text",
      text: view.glyph,
      textSize: 25,
      textWeight: "bold",
      textColor: { white: 1 },
      textAlignment: "center",
      frame: { x: badge.x - BADGE, y: badge.y - 16, w: BADGE * 2, h: 34 },
    })
  }
  if (view.level !== undefined) {
    const bar = { x: TEXT_X, y: middle + 10, w: textW, h: 6 }
    elements.push(
      {
        type: "rectangle",
        action: "fill",
        roundedRectRadii: 3,
        fillColor: { white: 1, alpha: 0.18 },
        frame: bar,
      },
      {
        type: "rectangle",
        action: "fill",
        roundedRectRadii: 3,
        fillColor: color,
        frame: {
          ...bar,
          w: Math.max(6, bar.w * Math.min(1, Math.max(0, view.level))),
        },
      },
    )
  } else if (view.subtitle) {
    elements.push({
      type: "text",
      ...SUBTITLE,
      text: view.subtitle,
      textColor: { white: 1, alpha: 0.62 },
      textLineBreak: "truncateTail",
      frame: { x: TEXT_X, y: middle + 3, w: textW, h: 19 },
    })
  }
  return { elements, width: width + MARGIN * 2 }
}

async function pulse(id: number, dim: boolean) {
  if (id !== pulseID || !canvas) return
  const target = canvas
  await hs.canvas.animate({ duration: PULSE_SECONDS }, () => {
    target.setElementAttribute(PULSE, "radius", dim ? BADGE - 5 : BADGE + 3)
  })
  return pulse(id, !dim)
}

function show(view: HUDView) {
  hideTimer?.stop()
  hideTimer = null
  pulseID += 1

  canvas ??= hs.canvas
    .create({ x: 0, y: 0, w: MIN_WIDTH, h: HEIGHT + MARGIN * 2 })
    .levelValue(hs.canvas.windowLevels.overlay)
    .behaviorList(["canJoinAllSpaces", "stationary", "fullScreenAuxiliary", "ignoresCycle"])
    .ignoreMouseEvents(true)

  const { elements, width } = layout(view, canvas)
  const height = HEIGHT + MARGIN * 2
  const screen = screenFrame()
  canvas.replaceElements(elements)
  canvas.setFrame({
    x: Math.round(screen.x + (screen.w - width) / 2),
    y: Math.round(screen.y + screen.h * 0.82 - height / 2),
    w: width,
    h: height,
  })
  canvas.show()
  if (view.pulse) void pulse(pulseID, true)
  if (view.seconds !== null) hideTimer = hs.timer.doAfter(view.seconds ?? DEFAULT_SECONDS, hide)
}

function hide() {
  hideTimer?.stop()
  hideTimer = null
  pulseID += 1
  canvas?.hide(0.18)
}

export const hud = {
  show,
  hide,
  success: (title: string, subtitle?: string) => show({ title, subtitle, symbol: "checkmark", color: "#30D158" }),
  warn: (title: string, subtitle?: string) =>
    show({
      title,
      subtitle,
      symbol: "exclamationmark",
      color: "#FF9F0A",
      seconds: 2.5,
    }),
}
