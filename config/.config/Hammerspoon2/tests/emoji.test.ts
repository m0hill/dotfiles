import assert from "node:assert/strict";
import { test } from "node:test";
import { searchEmoji } from "../src/modules/launcher/emoji.ts";

const top = (query: string, count = 3) => searchEmoji(query, {}, count).map(({ emoji }) => emoji);

test("finds emoji by meaning, not only by name", () => {
	const expected = {
		deploy: "🚀",
		lol: "😂",
		idk: "🤷",
		congrats: "🎉",
		furious: "😡",
		"mind blown": "🤯",
		"i am so tired": "😴",
	};
	for (const [query, emoji] of Object.entries(expected)) assert.ok(top(query).includes(emoji), `${query}: ${top(query)}`);
});

test("matches other forms of a word, unfinished words and emoticons", () => {
	assert.equal(top("celebrating")[0], "🎉");
	assert.ok(top("rocke").includes("🚀"));
	assert.equal(top(":)")[0], "🙂");
});

test("prefers emoji that fit every word", () => {
	assert.equal(top("red heart")[0], "❤️");
	assert.equal(top("broken heart")[0], "💔");
});

test("puts used emoji first", () => {
	const usage = { "🦥": { count: 1, lastUsed: 1 } };
	assert.equal(searchEmoji("", usage, 1)[0].emoji, "🦥");
	assert.equal(searchEmoji("slow", usage, 1)[0].emoji, "🦥");
});

test("finds nothing for nonsense", () => assert.deepEqual(top("zzqxv"), []));
