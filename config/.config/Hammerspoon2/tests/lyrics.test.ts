import { expect, test } from "bun:test"
import { lineAt, parseLRC } from "../src/modules/lyrics/lrc.ts"

test("reads repeated times and sorts by time, ignoring tags without one", () => {
  expect(parseLRC("[ar:Someone]\n[00:10.50][01:02.00] Chorus\r\n[00:05]Intro\n")).toStrictEqual([
    { time: 5, text: "Intro" },
    { time: 10.5, text: "Chorus" },
    { time: 62, text: "Chorus" },
  ])
})

test("a song without synced lyrics has no lines", () => expect(parseLRC(null)).toStrictEqual([]))

test("finds the line being sung", () => {
  const lines = parseLRC("[00:05]a\n[00:10]b")
  expect([0, 5, 9.9, 10, 99].map((position) => lineAt(lines, position))).toStrictEqual([-1, 0, 0, 1, 1])
})
