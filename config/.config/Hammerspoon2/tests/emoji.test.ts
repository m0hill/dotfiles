import { expect, test } from "bun:test"
import { searchEmoji } from "../src/modules/launcher/emoji/search.ts"

const top = (query: string, count = 3) => searchEmoji(query, {}, count).map(({ emoji }) => emoji)

test("finds emoji by meaning, not only by name", () => {
  const expected = {
    deploy: "🚀",
    lol: "😂",
    idk: "🤷",
    congrats: "🎉",
    furious: "😡",
    "mind blown": "🤯",
    "i am so tired": "😴",
  }
  for (const [query, emoji] of Object.entries(expected)) expect(top(query), query).toContain(emoji)
})

test("matches other forms of a word, unfinished words and emoticons", () => {
  expect(top("celebrating")[0]).toBe("🎉")
  expect(top("rocke")).toContain("🚀")
  expect(top(":)")[0]).toBe("🙂")
})

test("prefers emoji that fit every word", () => {
  expect(top("red heart")[0]).toBe("❤️")
  expect(top("broken heart")[0]).toBe("💔")
})

test("puts used emoji first", () => {
  const usage = { "🐌": { count: 6, lastUsed: 1 } }
  expect(top("slow")[0]).not.toBe("🐌")
  expect(searchEmoji("", usage, 1)[0].emoji).toBe("🐌")
  expect(searchEmoji("slow", usage, 1)[0].emoji).toBe("🐌")
})

test("finds nothing for nonsense", () => expect(top("zzqxv")).toStrictEqual([]))
