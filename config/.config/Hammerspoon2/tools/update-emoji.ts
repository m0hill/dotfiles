import * as v from "valibot"

const EMOJIBASE = "https://cdn.jsdelivr.net/npm/emojibase-data@18.0.0/en/data.json"
const EMOJILIB = "https://cdn.jsdelivr.net/npm/emojilib@4.0.3/dist/emoji-en-US.json"
const NEWEST_VERSION = 17
const COMPONENTS = 2

const WordsSchema = v.array(v.string())
const EntrySchema = v.object({
  emoji: v.string(),
  label: v.string(),
  tags: v.optional(WordsSchema),
  group: v.optional(v.number()),
  version: v.number(),
  emoticon: v.optional(v.union([v.string(), WordsSchema])),
})

async function load<T>(url: string, schema: v.GenericSchema<T>) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return v.parse(schema, await response.json())
}
const plain = (emoji: string) => emoji.replaceAll("\uFE0F", "")
const words = (list: string[]) =>
  new Set(list.map((word) => word.toLowerCase().replaceAll("’", "'").replace(/[_-]+/g, " ").trim()).filter(Boolean))

const [base, lib] = await Promise.all([load(EMOJIBASE, v.array(EntrySchema)), load(EMOJILIB, v.record(v.string(), WordsSchema))])
const libWords = new Map(Object.entries(lib).map(([emoji, list]) => [plain(emoji), list]))

const rows = base
  .filter(({ group, version }) => group !== undefined && group !== COMPONENTS && version <= NEWEST_VERSION)
  .map(({ emoji, label, tags = [], emoticon = [] }) => {
    const name = label.toLowerCase().replaceAll("’", "'")
    const a = words([...tags, ...[emoticon].flat()])
    const b = words(libWords.get(plain(emoji)) ?? [])
    a.delete(name)
    b.delete(name)
    const shared = [...a].filter((word) => b.has(word))
    const others = [...new Set([...a, ...b])].filter((word) => !shared.includes(word))
    return JSON.stringify([emoji, name, shared, others])
  })
await Bun.write(new URL("../src/modules/launcher/emoji/data.json", import.meta.url), `[\n${rows.join(",\n")}\n]\n`)
console.log(`${rows.length} emoji`)
