import type { Lifetime } from "../../../lib/lifetime.ts"

const SIZE = 96
const GAP_SECONDS = 0.02

function shrink(path: string) {
  const image = HSImage.fromPath(path)
  if (!image) return null
  const { w, h } = image.size
  const scale = SIZE / Math.max(w, h, 1)
  image.size = new HSSize(w * scale, h * scale)
  return image
}

export function createThumbnails(lifetime: Lifetime, onLoaded: () => void) {
  const images: Map<string, HSImage | null> = new Map()
  let waiting: string[] = []
  const timer = lifetime.timer()
  let loading = false

  function loadNext() {
    const path = waiting.shift()
    if (path !== undefined) images.set(path, shrink(path))
    loading = waiting.length > 0
    if (loading) timer.after(GAP_SECONDS, loadNext)
    else onLoaded()
  }

  return {
    get: (path: string) => images.get(path),
    keep(paths: string[]) {
      const wanted = new Set(paths)
      for (const path of images.keys()) if (!wanted.has(path)) images.delete(path)
      waiting = [...wanted].filter((path) => !images.has(path))
      if (loading || waiting.length === 0) return
      loading = true
      timer.after(GAP_SECONDS, loadNext)
    },
  }
}
