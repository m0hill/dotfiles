import assert from "node:assert/strict";
import { test } from "node:test";
import { rank, type Searchable } from "../src/modules/launcher/rank.ts";

const titles = (query: string, items: Searchable[], limit = 10) => rank(query, items, limit).map(({ item }) => item.title);
const named = (...names: string[]) => names.map((title) => ({ title }));

test("ranks exact, prefix, word start, substring, then scattered letters", () => {
	const items = named("Mxaxil", "Hotmail", "Proton Mail", "Mailspring", "Mail");
	assert.deepEqual(titles("mail", items), ["Mail", "Mailspring", "Proton Mail", "Hotmail", "Mxaxil"]);
});

test("an empty query keeps the given order, up to the limit", () => {
	assert.deepEqual(titles("  ", named("Zed", "Arc", "Mail"), 2), ["Zed", "Arc"]);
});

test("equally good matches keep the given order, so the most used app comes first", () => {
	assert.deepEqual(titles("not", named("Notion", "Notify")), ["Notion", "Notify"]);
});

test("aliases find an app by another name", () => {
	const items = [{ title: "Prefab" }, { title: "System Settings", aliases: ["preferences", "prefs"] }];
	assert.equal(titles("prefs", items)[0], "System Settings");
});

test("text found in an image matches, but below every title", () => {
	const items = [{ title: "Image 10 × 10", hidden: "Your invoice total" }, { title: "ixnxvxoxixcxe" }];
	assert.deepEqual(titles("invoice", items), ["ixnxvxoxixcxe", "Image 10 × 10"]);
});

test("leaves out what doesn't match", () => {
	assert.deepEqual(titles("xyz", named("Mail", "Notes")), []);
});
