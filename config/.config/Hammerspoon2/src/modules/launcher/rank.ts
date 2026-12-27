// Search ranking. Kept free of `hs` so it can be tested outside Hammerspoon.

/** `hidden` is matched like the title but always ranks below it, such as text found in an image. */
export type Searchable = {
  title: string
  aliases?: string[]
  hidden?: string
}

const WORD_BREAK = /[\s\-./_]/

/** Letters of the query found in order. Close together and early ones score higher. */
function scoreFuzzy(query: string, text: string) {
  let matched = 0
  let score = 0
  let streak = 0
  let last = -2
  for (let i = 0; i < text.length && matched < query.length; i++) {
    if (text[i] !== query[matched]) continue
    streak = last + 1 === i ? streak + 1 : 0
    score += 20 + streak * 8 - Math.min(i - matched, 30)
    last = i
    matched += 1
  }
  return matched === query.length ? 4500 + score - text.length * 0.1 : null
}

/**
 * Exact matches first, then prefixes, starts of words, anywhere in the text, and scattered letters.
 * @param query Lowercase
 * @param text Lowercase
 * @returns null when the text doesn't match
 */
function scoreText(query: string, text: string): number | null {
  const first = text.indexOf(query)
  if (first === 0) return (text.length === query.length ? 10000 : 9200) - Math.min(text.length, 500)
  if (first < 0) return scoreFuzzy(query, text)
  for (let at = first; at > 0; at = text.indexOf(query, at + 1)) {
    if (WORD_BREAK.test(text[at - 1])) return 8600 - Math.min(at, 500)
  }
  return 7600 - Math.min(first, 500)
}

/** The best matches first. Equal matches, and an empty query, keep the order given. */
export function rank<T extends Searchable>(query: string, items: T[], limit: number): { item: T; score: number }[] {
  const needle = query.trim().toLowerCase()
  if (needle === "") return items.slice(0, limit).map((item) => ({ item, score: 0 }))
  const matches: { item: T; score: number }[] = []
  for (const item of items) {
    let score = scoreText(needle, item.title.toLowerCase())
    for (const alias of item.aliases ?? []) {
      const aliasScore = scoreText(needle, alias)
      if (aliasScore !== null && aliasScore > (score ?? 0)) score = aliasScore
    }
    if (score === null && item.hidden) {
      const at = item.hidden.toLowerCase().indexOf(needle)
      if (at >= 0) score = 4000 - Math.min(at, 500)
    }
    if (score !== null) matches.push({ item, score })
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, limit)
}
