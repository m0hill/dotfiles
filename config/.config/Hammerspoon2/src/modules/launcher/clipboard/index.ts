// The clipboard history rows of the launcher.

import type { ModuleContext } from "../../../types.ts"
import { hud } from "../../../lib/hud.ts"
import { inAppUnderneath, type Icons, type Item, type Row } from "../item.ts"
import { createHistory, imagePath, type Clip } from "./history.ts"
import { createThumbnails } from "./thumbnails.ts"

const MAX_TEXT = 120

function age(timestamp: number) {
  const seconds = Math.max(0, Date.now() / 1000 - timestamp)
  if (seconds < 60) return "just now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return `${Math.floor(seconds / 86400)} d ago`
}

/** @param onChange Called when the rows may look different */
export function createClips(context: ModuleContext, icons: Icons, onChange: () => void) {
  const thumbnails = createThumbnails(context, onChange)
  const history = createHistory(context, () => {
    loadThumbnails()
    onChange()
  })
  const loadThumbnails = () => thumbnails.keep(history.all().flatMap((clip) => imagePath(clip) ?? []))
  loadThumbnails()

  function icon(clip: Clip) {
    const path = imagePath(clip)
    if (path) return thumbnails.get(path) ?? icons("photo", () => HSImage.fromSymbol("photo"))
    if (clip.type === "files" && clip.paths) {
      const [first] = clip.paths
      return icons(first, () => HSImage.iconForFile(first))
    }
    const bundleID = clip.sourceBundleId
    return bundleID ? icons(bundleID, () => HSImage.fromAppBundle(bundleID, "doc.on.clipboard")) : undefined
  }

  function restore(clip: Clip) {
    if (history.write(clip)) return true
    hud.warn("Could not copy it", "The clip may have been removed")
    return false
  }

  function row(clip: Clip): Row {
    const copy = () => {
      if (restore(clip)) hud.success("Copied")
    }
    return {
      id: clip.imageFile ?? `${clip.type}:${clip.createdAt}:${clip.text.length}`,
      text: clip.text
        .slice(0, MAX_TEXT * 4)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_TEXT),
      subText: [clip.source, age(clip.createdAt)].filter(Boolean).join(" · "),
      image: icon(clip),
      choose() {
        if (restore(clip)) inAppUnderneath(() => hs.eventtap.keyStroke(["cmd"], "v"))
      },
      chooseAlternate: copy,
      copy,
      path: imagePath(clip) ?? clip.paths?.[0],
      remove: () => history.remove(clip),
      preview: clip,
    }
  }

  return {
    items: () =>
      history.all().map((clip): Item => ({
        title: `${clip.text} ${clip.source ?? ""}`,
        hidden: clip.imageText,
        row: () => row(clip),
      })),
    count: () => history.all().length,
    check: history.check,
    clear: history.clear,
  }
}
