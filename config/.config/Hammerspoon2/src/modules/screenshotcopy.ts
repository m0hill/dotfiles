import type { ModuleDefinition } from "../types.ts"
import { HOME, abbreviate, basename, expand, readBytes } from "../lib/files.ts"
import { readPreference } from "../lib/macos.ts"
import { notifyError } from "../lib/notify.ts"

const SCREENSHOT_ATTRIBUTE = "com.apple.metadata:kMDItemIsScreenCapture"
const IMAGE_FILE = /\.(png|jpe?g|tiff?|gif|heic|pdf)$/i
const RECENT_SECONDS = 15
const POLL_SECONDS = 0.05

async function screenshotFolder() {
  const configured = await readPreference("com.apple.screencapture", "location")
  return configured ? expand(configured).replace(/\/+$/, "") : `${HOME}/Desktop`
}

function isNewScreenshot(path: string) {
  if (!IMAGE_FILE.test(path) || basename(path).startsWith(".")) return false
  const attributes = hs.fs.attributes(path)
  if (attributes?.type !== "file") return false
  if (hs.timer.secondsSinceEpoch() - attributes.creationDate > RECENT_SECONDS) return false
  return (hs.fs.xattrList(path) ?? []).includes(SCREENSHOT_ATTRIBUTE)
}

export default {
  id: "screenshotcopy",
  name: "Screenshot Copy",
  symbol: "camera.viewfinder",
  description: "Copies new screenshots to the clipboard",
  enabledByDefault: true,
  start(context) {
    const pollTimer = context.timer()
    let folder: string | null = null
    let stopWatching = () => {}
    let listedAt: number | undefined
    let listed: Set<string> = new Set()
    const copied: Set<string> = new Set()

    function copy(path: string) {
      const file = { "public.file-url": hs.fs.urlFromPath(path), "public.utf8-plain-text": path }
      const isPNG = /\.png$/i.test(path)
      const original = isPNG || /\.jpe?g$/i.test(path) ? readBytes(path) : null
      let written = hs.pasteboard.writeObjects(original ? { [isPNG ? "public.png" : "public.jpeg"]: original, ...file } : file)
      if (!isPNG || !original) {
        const change = hs.pasteboard.changeCount
        const png = HSImage.fromPath(path)?.toUint8Array("png")
        if (written && hs.pasteboard.changeCount !== change) return
        written = !!png && hs.pasteboard.writeObjects({ "public.png": png, ...file })
      }
      if (!written) notifyError("Could not copy the screenshot", basename(path))
    }

    function consider(path: string) {
      if (copied.has(path) || !isNewScreenshot(path)) return
      copied.add(path)
      copy(path)
    }

    function scan() {
      if (!folder) return
      const modified = hs.fs.attributes(folder)?.modificationDate
      if (modified === listedAt) return
      listedAt = modified
      const names = hs.fs.list(folder) ?? []
      const added = names.filter((name) => !listed.has(name))
      listed = new Set(names)
      for (const name of added) consider(`${folder}/${name}`)
    }

    function changed(paths: string[]) {
      scan()
      for (const path of paths) consider(path)
    }

    async function followFolder() {
      const next = await screenshotFolder()
      if (!context.isActive() || next === folder) return
      folder = next
      stopWatching()
      listedAt = hs.fs.attributes(next)?.modificationDate
      listed = new Set(hs.fs.list(next) ?? [])
      pollTimer.every(POLL_SECONDS, scan)
      if (!hs.fs.isDirectory(next)) {
        notifyError("Screenshot folder is missing", abbreviate(next))
        return
      }
      const watcher = hs.fs.createPathWatcher(next).setCallback(changed).start()
      stopWatching = context.onEnd(() => watcher.destroy())
    }

    followFolder().catch((error: unknown) => notifyError("Could not watch for screenshots", error))

    return {
      prepareMenu: followFolder,
      menu: () => [
        {
          title: `Open ${folder ? abbreviate(folder) : "Folder"}`,
          disabled: !folder,
          fn: () => {
            if (folder) hs.urlevent.openURL(hs.fs.urlFromPath(folder))
          },
        },
      ],
    }
  },
} satisfies ModuleDefinition
