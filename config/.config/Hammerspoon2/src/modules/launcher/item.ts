import type { Clip } from "./clipboard/history.ts"
import type { Searchable } from "./rank.ts"
import { abbreviate } from "../../lib/files.ts"
import { hud } from "../../lib/hud.ts"
import { openPath, showInFinder } from "../../lib/macos.ts"

export type Row = {
  id: string
  text: string
  subText?: string
  image?: HSImage
  choose(): void
  chooseAlternate(): void
  copy?(): void
  path?: string
  remove?(): void
  preview?: Clip
}

export type Item = Searchable & { row(): Row }

export function createIcons() {
  const images: Map<string, HSImage | null> = new Map()
  return (key: string, load: () => HSImage | null) => {
    let image = images.get(key)
    if (image === undefined) {
      image = load()
      images.set(key, image)
    }
    return image ?? undefined
  }
}

export type Icons = ReturnType<typeof createIcons>

export const pathRow = (title: string, path: string, icons: Icons): Row => ({
  id: path,
  text: title,
  subText: abbreviate(path),
  image: icons(path, () => HSImage.iconForFile(path)),
  choose: () => openPath(path),
  chooseAlternate: () => showInFinder(path),
  copy() {
    if (hs.pasteboard.writeString(path)) hud.success("Path copied")
  },
  path,
})

const FOCUS_SECONDS = 0.08

export const inAppUnderneath = (action: () => void) => void hs.timer.doAfter(FOCUS_SECONDS, action)
