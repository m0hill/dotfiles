// Shows the selected clip beside the launcher.

import { readBytes } from "../../../lib/files.ts"
import type { Lifetime } from "../../../lib/lifetime.ts"
import { screenFrame } from "../../../lib/macos.ts"
import { imagePath, type Clip } from "./history.ts"

const WIDTH = 440
const HEIGHT = 525
const GAP = 10
/** How much space it takes beside the launcher */
export const PREVIEW_SPACE = GAP + WIDTH
const UPDATE_SECONDS = 0.06 // skips clips passed over while an arrow key is held
const MAX_INLINE_IMAGE = 3 * 1024 * 1024
const MAX_IMAGE_SIDE = 1400
const MAX_TEXT = 20000

const PAGE = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  :root { color-scheme: light dark; --bg: rgba(246,246,248,.97); --fg: rgba(0,0,0,.86); --muted: rgba(0,0,0,.5); --line: rgba(0,0,0,.1); }
  @media (prefers-color-scheme: dark) {
    :root { --bg: rgba(34,34,37,.97); --fg: rgba(255,255,255,.88); --muted: rgba(255,255,255,.52); --line: rgba(255,255,255,.11); }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: transparent; font: 13px/1.55 -apple-system, sans-serif; color: var(--fg); }
  body { display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  main { flex: 1; min-height: 0; overflow: auto; padding: 18px 20px; display: flex; }
  pre { margin: 0; width: 100%; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; tab-size: 4; }
  pre.code { font: 12px/1.55 ui-monospace, Menlo, monospace; }
  img { margin: auto; max-width: 100%; max-height: 100%; border-radius: 8px; }
  footer { padding: 11px 20px 12px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; display: flex; gap: 12px; justify-content: space-between; }
  footer span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
<main></main><footer><span id="details"></span><span>↩ Paste&ensp; ⌥↩ Copy</span></footer>
<script>
  function render({ image, text, code, details }) {
    const main = document.querySelector("main")
    const content = document.createElement(image ? "img" : "pre")
    if (image) content.src = image
    else {
      content.textContent = text
      content.className = code ? "code" : ""
    }
    main.replaceChildren(content)
    main.scrollTop = 0
    document.getElementById("details").textContent = details
  }
</script>`

function imageURL(clip: Clip) {
  const path = imagePath(clip)
  if (!path) return null
  if ((clip.imageBytes ?? 0) <= MAX_INLINE_IMAGE) {
    const bytes = readBytes(path)
    return bytes && `data:image/png;base64,${hs.hashing.base64Encode(bytes)}`
  }
  const image = HSImage.fromPath(path)
  if (!image) return null
  const { w, h } = image.size
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(w, h))
  image.size = new HSSize(w * scale, h * scale)
  return image.toDataURL("jpeg")
}

const looksLikeCode = (text: string) => /[{};]\s*$|^\s*(<\w|[$#]\s|import |const |def |function )/m.test(text)

function content(clip: Clip) {
  const when = new Date(clip.createdAt * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
  const text = clip.type === "files" ? (clip.paths ?? []).join("\n") : clip.text
  const size =
    clip.type === "image"
      ? `${clip.width} × ${clip.height}`
      : clip.type === "text"
        ? `${text.length.toLocaleString("en")} characters`
        : null
  return {
    image: clip.type === "image" ? imageURL(clip) : null,
    text: text.slice(0, MAX_TEXT),
    code: clip.type === "text" && looksLikeCode(text.slice(0, 2000)),
    details: [clip.source, when, size].filter(Boolean).join(" · "),
  }
}

function frameBeside(launcher: HSRect) {
  const screen = screenFrame()
  const x = launcher.x + launcher.w + GAP
  const width = Math.min(WIDTH, screen.x + screen.w - x - GAP)
  const height = Math.min(HEIGHT, screen.y + screen.h - launcher.y - GAP)
  return new HSRect(x, launcher.y, width, height)
}

export function createPreview(lifetime: Lifetime) {
  let panel: { window: HSUIWindow; page: UIWebView } | null = null
  const timer = lifetime.timer()
  let loaded = false
  let visible = false
  let waiting: string | null = null

  function open(frame: HSRect) {
    const page = hs.ui
      .webview()
      .contentBackground(false)
      .onLoadChange((isLoading) => {
        if (isLoading) return
        loaded = true
        if (waiting) page.execJS(waiting)
        waiting = null
      })
      .loadHTML(PAGE)
    const window = hs.ui
      .window(frame)
      .titled(false)
      .allowKeyboardFocus(false)
      .level("popUpMenu")
      .behaviorList(["canJoinAllSpaces", "fullScreenAuxiliary", "transient", "ignoresCycle"])
      .backgroundColor("#00000000")
      .webview(page)
    return { window, page }
  }

  function hide() {
    timer.stop()
    if (visible) panel?.window.hide()
    visible = false
  }

  lifetime.onEnd(() => {
    hide()
    panel?.window.destroy()
    panel = null
  })

  return {
    show(clip: Clip, launcher: HSRect) {
      timer.after(UPDATE_SECONDS, () => {
        const frame = frameBeside(launcher)
        panel ??= open(frame)
        const script = `render(${JSON.stringify(content(clip))})`
        if (loaded) panel.page.execJS(script)
        else waiting = script
        panel.window.setFrame(frame)
        if (!visible) panel.window.show()
        visible = true
      })
    },
    hide,
  }
}
