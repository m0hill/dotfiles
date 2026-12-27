// Rebuilds src/modules/launcher/emoji/data.json from two MIT-licensed lists of search words: emojibase-data and
// emojilib. Run it with `bun tools/update-emoji.ts` when macOS gains new emoji, after raising NEWEST_VERSION.

import { isArrayOf, isNumber, isOptional, isRecordOf, isShape, isString, type Check } from "../src/lib/check.ts"

const EMOJIBASE = "https://cdn.jsdelivr.net/npm/emojibase-data@18.0.0/en/data.json"
const EMOJILIB = "https://cdn.jsdelivr.net/npm/emojilib@4.0.3/dist/emoji-en-US.json"
/** The newest Unicode emoji version that macOS can draw */
const NEWEST_VERSION = 17
const COMPONENTS = 2 // the group for skin tones and hair, which aren't used alone

type Entry = { emoji: string; label: string; tags?: string[]; group?: number; version: number; emoticon?: string | string[] }

const isWords = isArrayOf(isString)
const isEntry: Check<Entry> = isShape({
  emoji: isString,
  label: isString,
  tags: isOptional(isWords),
  group: isOptional(isNumber),
  version: isNumber,
  emoticon: isOptional((value): value is string | string[] => isString(value) || isWords(value)),
})

async function load<T>(url: string, check: Check<T>) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  const list: unknown = await response.json()
  if (!check(list)) throw new Error(`${url} has changed its format`)
  return list
}
const plain = (emoji: string) => emoji.replaceAll("\uFE0F", "")
const words = (list: string[]) =>
  new Set(list.map((word) => word.toLowerCase().replaceAll("’", "'").replace(/[_-]+/g, " ").trim()).filter(Boolean))

const [base, lib] = await Promise.all([load(EMOJIBASE, isArrayOf(isEntry)), load(EMOJILIB, isRecordOf(isWords))])
const libWords = new Map(Object.entries(lib).map(([emoji, list]) => [plain(emoji), list]))

const rows = base
  .filter(({ group, version }) => group !== undefined && group !== COMPONENTS && version <= NEWEST_VERSION)
  .map(({ emoji, label, tags = [], emoticon = [] }) => {
    const name = label.toLowerCase().replaceAll("’", "'")
    const a = words([...tags, ...[emoticon].flat()])
    const b = words(libWords.get(plain(emoji)) ?? [])
    a.delete(name)
    b.delete(name)
    // Words both lists agree on describe the emoji best.
    const shared = [...a].filter((word) => b.has(word))
    const others = [...new Set([...a, ...b])].filter((word) => !shared.includes(word))
    return JSON.stringify([emoji, name, shared, others])
  })
await Bun.write(new URL("../src/modules/launcher/emoji/data.json", import.meta.url), `[\n${rows.join(",\n")}\n]\n`)
console.log(`${rows.length} emoji`)
