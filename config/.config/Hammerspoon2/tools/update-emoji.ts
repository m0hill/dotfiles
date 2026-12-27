// Rebuilds src/modules/launcher/emoji-data.json from two MIT-licensed lists of search words: emojibase-data and
// emojilib. Run it with `node tools/update-emoji.ts` when macOS gains new emoji, after raising NEWEST_VERSION.

import { writeFileSync } from "node:fs";

const EMOJIBASE = "https://cdn.jsdelivr.net/npm/emojibase-data@18.0.0/en/data.json";
const EMOJILIB = "https://cdn.jsdelivr.net/npm/emojilib@4.0.3/dist/emoji-en-US.json";
/** The newest Unicode emoji version that macOS can draw */
const NEWEST_VERSION = 17;
const COMPONENTS = 2; // the group for skin tones and hair, which aren't used alone

type Entry = { emoji: string; label: string; tags?: string[]; group?: number; version: number; emoticon?: string | string[] };

const load = async (url: string) => {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${url} answered ${response.status}`);
	return response.json();
};
const plain = (emoji: string) => emoji.replaceAll("\uFE0F", "");
const words = (list: string[]) =>
	new Set(list.map((word) => word.toLowerCase().replaceAll("’", "'").replace(/[_-]+/g, " ").trim()).filter(Boolean));

const [base, lib]: [Entry[], Record<string, string[]>] = await Promise.all([load(EMOJIBASE), load(EMOJILIB)]);
const libWords = new Map(Object.entries(lib).map(([emoji, list]) => [plain(emoji), list]));

const rows = base
	.filter(({ group, version }) => group !== undefined && group !== COMPONENTS && version <= NEWEST_VERSION)
	.map(({ emoji, label, tags = [], emoticon = [] }) => {
		const name = label.toLowerCase().replaceAll("’", "'");
		const a = words([...tags, ...[emoticon].flat()]);
		const b = words(libWords.get(plain(emoji)) ?? []);
		a.delete(name);
		b.delete(name);
		// Words both lists agree on describe the emoji best.
		const shared = [...a].filter((word) => b.has(word));
		const others = [...new Set([...a, ...b])].filter((word) => !shared.includes(word));
		return JSON.stringify([emoji, name, shared, others]);
	});
writeFileSync(new URL("../src/modules/launcher/emoji-data.json", import.meta.url), `[\n${rows.join(",\n")}\n]\n`);
console.log(`${rows.length} emoji`);
