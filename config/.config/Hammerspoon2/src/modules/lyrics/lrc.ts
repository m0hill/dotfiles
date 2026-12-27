// Timed lyrics in the LRC format. Kept free of `hs` so it can be tested outside Hammerspoon.

export type Line = { time: number; text: string }

/**
 * @param source Lines such as "[01:02.50] text", which can have several times
 * @returns In order of time
 */
export function parseLRC(source: string | null | undefined): Line[] {
  const lines = (source ?? "").split(/\r?\n/).flatMap((raw) => {
    const text = raw.replace(/\[[^\]]*\]/g, "").trim()
    return [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map(([, minutes, seconds]) => ({
      time: Number(minutes) * 60 + Number(seconds),
      text,
    }))
  })
  return lines.sort((a, b) => a.time - b.time)
}

/**
 * @param position Seconds into the song
 * @returns The line being sung, or -1 before the first one
 */
export const lineAt = (lines: Line[], position: number): number => lines.findLastIndex((line) => line.time <= position)
