export type Line = { time: number; text: string }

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

export const lineAt = (lines: Line[], position: number): number => lines.findLastIndex((line) => line.time <= position)
