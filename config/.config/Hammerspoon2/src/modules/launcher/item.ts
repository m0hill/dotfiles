// What the launcher shows. Each source of results says what its own rows do.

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
  /** Return */
  choose(): void
  /** Return with Option */
  chooseAlternate(): void
  /** The rest are for the menu of the row. A row that can't be copied has no menu. */
  copy?(): void
  /** The file it stands for */
  path?: string
  remove?(): void
  /** Shown beside the launcher while the row is selected */
  preview?: Clip
}

/** Something to search. Its row is only made if it is shown. */
export type Item = Searchable & { row(): Row }

/** The same image object each time, so an unchanged row isn't drawn or reported as a new one. */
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

// The app underneath has to get keyboard focus back before it can take keys.
const FOCUS_SECONDS = 0.08

/** Runs `action`, which presses keys, in the app that the launcher was opened over. */
export const inAppUnderneath = (action: () => void) => void hs.timer.doAfter(FOCUS_SECONDS, action)
