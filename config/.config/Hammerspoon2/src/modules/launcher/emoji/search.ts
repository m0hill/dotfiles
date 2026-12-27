// Emoji search by meaning: every emoji has a list of related words, so "deploy" finds a rocket and "lol" a laughing
// face. Kept free of `hs` so it can be tested outside Hammerspoon.

import type { Usage } from "../usage.ts"
import { isArrayOf, isString } from "../../../lib/check.ts"
import data from "./data.json" with { type: "json" }

export type Emoji = { emoji: string; name: string; words: string[] }

// Roughly the most used ones. They come first when nothing has been typed, and win when a word fits many emoji.
const POPULAR = [
  ..."😂 ❤️ 🤣 👍 😭 🙏 😘 🥰 😍 😊 🎉 😁 💕 🥺 😅 🔥 🤦 🤷 🙄 😆 🤗 😉 🎂 🤔 👏 🙂 😳 🥳 😎 👌 💜 😔 💪 😢 💯 👀 😡 💀 🚀 ✅ ❌ ⚠️ 🐛 💡".split(
    " ",
  ),
  ..."😴 🤯 😱 😬 🫡 🫠 🤝 👋 😤 🤮 🤡 💩 🎯 ⭐ ☕ 🍕 🍻 💰 📌 🔗 📅 ⏰ 🌙 ☀️".split(" "),
]
const POPULAR_BONUS = 12
const MAX_USE_BONUS = 24

/** Meanings the lists miss. Add your own here, separated by commas. */
const EXTRA: Record<string, string> = {
  "🚀": "ship, shipped, release, fast, lets go",
  "🎉": "congrats, congratulations, shipped, welcome",
  "✅": "lgtm, approved, yes, works",
  "❌": "no, wrong, failed, nope, reject",
  "🚫": "no, forbidden, banned, stop",
  "👍": "lgtm, sounds good, approved",
  "👎": "no, nope, disagree",
  "👋": "welcome, hello, goodbye",
  "🤗": "welcome, hug",
  "😬": "cringe, yikes, oops",
  "🫣": "cringe, peek, scared",
  "😡": "furious, rage, pissed",
  "🤬": "furious, rage, pissed, swearing",
  "🤫": "shut up, secret, shh",
  "🤐": "shut up",
  "🫡": "salute, on it, yes sir, will do",
  "👀": "looking, reviewing, sus, interesting",
  "🤨": "sus, really",
  "🤡": "clown, stupid, joke",
  "😅": "oops, phew, my bad",
  "🙏": "sorry, thank you",
  "💯": "facts, agree, exactly, real",
  "🧢": "lie, lying, no cap",
  "⏳": "wait, waiting, loading, pending",
  "⚡": "fast, quick, performance",
  "🐛": "defect, issue",
  "💻": "code, coding, work, laptop",
  "💼": "work, job",
  "🗑️": "delete, remove",
  "🔧": "fix, config",
  "🛠️": "fix, build, wip",
  "🚧": "wip, in progress",
  "🤖": "ai, llm, agent",
  "🤯": "wtf, omg",
  "😳": "wtf",
  "🤦": "bruh, stupid",
  "🥺": "cute",
  "😍": "cute",
  "🚗": "car, drive",
  "☀️": "good morning",
  "👏": "well done",
  "💀": "dying, im dead, bruh",
  "🫠": "dying, help",
}

const FILLER = new Set("a am an and are feeling for i i'm im is it me my of so the to very with".split(" "))

type Term = { text: string; stem: string; weight: number }
type Indexed = Emoji & { terms: Term[] }

const plain = (emoji: string) => emoji.replaceAll("\uFE0F", "")
const popularity = new Map(POPULAR.map((emoji, index) => [plain(emoji), 1 - index / POPULAR.length]))

/** So "celebrating", "celebrated" and "celebrate" are the same word. */
function stem(word: string) {
  if (word.length < 5) return word.length > 3 ? word.replace(/([^s])s$/, "$1") : word
  return word
    .replace(/(ations?|ating|ated|ates?|ingly|ings?|edly|ed|ers?|es|s|ly|ness|y|e)$/, "")
    .replace(/([^aeiouls])\1$/, "$1")
}

function terms(emoji: string, name: string, shared: string[], others: string[]) {
  const all: Term[] = []
  const add = (phrase: string, weight: number) => {
    all.push({ text: phrase, stem: stem(phrase), weight })
    const parts = phrase.split(/[\s:,]+/).filter((part) => part && !FILLER.has(part))
    if (parts.length > 1) for (const part of parts) all.push({ text: part, stem: stem(part), weight: weight - 10 })
  }
  add(name, 100)
  for (const word of shared) add(word, 85)
  for (const word of others) add(word, 70)
  for (const word of EXTRA[emoji]?.split(", ") ?? []) add(word, 95)
  return all
}

type Entry = [emoji: string, name: string, shared: string[], others: string[]]

const isWords = isArrayOf(isString)
const isEntry = (row: unknown): row is Entry =>
  Array.isArray(row) && isString(row[0]) && isString(row[1]) && isWords(row[2]) && isWords(row[3])

let index: Indexed[] | null = null

const emojis = () =>
  (index ??= data.filter(isEntry).map(([emoji, name, shared, others]) => ({
    emoji,
    name,
    words: [...shared, ...others],
    terms: terms(emoji, name, shared, others),
  })))

/** @returns 0 when the emoji has nothing to do with the word */
function scoreWord(word: string, wordStem: string, { terms }: Indexed) {
  let best = 0
  for (const { text, stem: termStem, weight } of terms) {
    if (weight <= best) continue
    let score = 0
    if (text === word) score = weight
    else if (termStem === wordStem) score = weight * 0.9
    else if (text.startsWith(word)) score = weight * (0.5 + (0.3 * word.length) / text.length)
    else if (word.length > 2 && text.includes(word)) score = weight * 0.35
    if (score > best) best = score
  }
  return best
}

function bonus(emoji: string, usage: Usage) {
  const used = Math.min(MAX_USE_BONUS, (usage[emoji]?.count ?? 0) * 4)
  return used + (popularity.get(plain(emoji)) ?? 0) * POPULAR_BONUS
}

/** The best matches first. An empty query gives the ones used most, then popular ones, then the rest. */
export function searchEmoji(query: string, usage: Usage, limit: number): Emoji[] {
  const text = query.toLowerCase().replaceAll("’", "'").replaceAll("_", " ").trim()
  if (text === "") {
    const order = ({ emoji }: Emoji) => (usage[emoji] ? 1000 + usage[emoji].count : (popularity.get(plain(emoji)) ?? 0))
    return [...emojis()]
      .sort((a, b) => order(b) - order(a) || (usage[b.emoji]?.lastUsed ?? 0) - (usage[a.emoji]?.lastUsed ?? 0))
      .slice(0, limit)
  }
  const all = text.split(/\s+/)
  const useful = all.filter((word) => !FILLER.has(word))
  const words = (useful.length > 0 ? useful : all).map((word) => ({ word, stem: stem(word) }))
  const phraseStem = stem(text)
  const matches: { emoji: Indexed; score: number; matched: number }[] = []
  for (const emoji of emojis()) {
    const scores = words.map(({ word, stem: wordStem }) => scoreWord(word, wordStem, emoji))
    const matched = scores.filter((score) => score > 0).length
    const phrase = words.length > 1 || all.length > 1 ? scoreWord(text, phraseStem, emoji) : 0
    if (matched === 0 && phrase === 0) continue
    const average = scores.reduce((sum, score) => sum + score, 0) / words.length
    matches.push({ emoji, matched, score: Math.max(average, phrase && phrase + 20) + bonus(emoji.emoji, usage) })
  }
  // Emoji that fit every word, or if there are none, those that fit the most.
  const most = Math.max(0, ...matches.map(({ matched }) => matched))
  return matches
    .filter(({ matched }) => matched === most)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ emoji }) => emoji)
}
