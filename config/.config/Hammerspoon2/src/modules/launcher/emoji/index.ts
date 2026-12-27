// The emoji rows of the launcher.

import type { ModuleContext } from "../../../types.ts"
import { hud } from "../../../lib/hud.ts"
import { inAppUnderneath, type Icons, type Row } from "../item.ts"
import { createUsage } from "../usage.ts"
import { searchEmoji, type Emoji } from "./search.ts"

const MAX_ROWS = 40
const ICON_SIZE = 32
const WARM_UP_SECONDS = 2

export function createEmoji(context: ModuleContext, icons: Icons) {
  const usage = createUsage(context, "emojiUsage")
  let canvas: HSCanvas | null = null

  /** Reuses one canvas, because creating one takes longer than drawing on it. */
  function draw(emoji: string) {
    const [w, h] = [ICON_SIZE, ICON_SIZE]
    canvas ??= hs.canvas.create({ x: 0, y: 0, w, h })
    canvas.replaceElements([
      { type: "text", text: emoji, textSize: w * 0.78, textAlignment: "center", frame: { x: 0, y: 0, w, h } },
    ])
    return canvas.imageFromCanvas()
  }

  function row({ emoji, name, words }: Emoji): Row {
    const copy = () => {
      if (hs.pasteboard.writeString(emoji)) hud.success(`${emoji} copied`)
    }
    return {
      id: emoji,
      text: name[0].toUpperCase() + name.slice(1),
      subText: words.slice(0, 8).join(", "),
      image: icons(emoji, () => draw(emoji)),
      choose() {
        usage.record(emoji)
        // Typed rather than pasted, so what is on the clipboard stays.
        inAppUnderneath(() => hs.eventtap.keyStrokes(emoji))
      },
      chooseAlternate: copy,
      copy,
    }
  }

  const rows = (query: string) => searchEmoji(query, usage.counts(), MAX_ROWS).map(row)

  context.onEnd(() => canvas?.destroy())
  // Reads the emoji and draws the first ones, so that they open at once.
  context.timer().after(WARM_UP_SECONDS, () => void rows(""))

  return { rows }
}
