import assert from "node:assert/strict";
import { test } from "node:test";
import { lineAt, parseLRC } from "../src/modules/lyrics/lrc.ts";

test("reads repeated times and sorts by time, ignoring tags without one", () => {
	assert.deepEqual(parseLRC("[ar:Someone]\n[00:10.50][01:02.00] Chorus\r\n[00:05]Intro\n"), [
		{ time: 5, text: "Intro" },
		{ time: 10.5, text: "Chorus" },
		{ time: 62, text: "Chorus" },
	]);
});

test("a song without synced lyrics has no lines", () => assert.deepEqual(parseLRC(null), []));

test("finds the line being sung", () => {
	const lines = parseLRC("[00:05]a\n[00:10]b");
	assert.deepEqual(
		[0, 5, 9.9, 10, 99].map((position) => lineAt(lines, position)),
		[-1, 0, 0, 1, 1],
	);
});
