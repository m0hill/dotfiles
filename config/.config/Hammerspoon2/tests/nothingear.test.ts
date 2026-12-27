import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMANDS, decode, encode, parseBattery, replyTo } from "../src/modules/nothingear/protocol.ts";

const bytes = (hex: string) => new Uint8Array(hex.split(" ").map((byte) => Number.parseInt(byte, 16)));

// These frames were exchanged with real earbuds.
test("encodes commands with their checksum", () => {
	assert.deepEqual(encode(COMMANDS.noiseSet, [1, 7, 0]), bytes("55 60 01 0f f0 03 00 01 01 07 00 fa 77"));
	assert.deepEqual(encode(COMMANDS.noiseQuery, [3]), bytes("55 60 01 1e c0 01 00 01 03 9c 89"));
});

test("decodes a reply, which has no checksum", () => {
	const frame = decode(bytes("55 60 01 1e 40 06 00 01 01 07 00 02 01 00"));
	assert.equal(frame?.command, replyTo(COMMANDS.noiseQuery));
	assert.equal(frame?.payload[1], 7);
});

test("ignores cut-off frames and other data", () => {
	assert.equal(decode(bytes("55 60 01 1e 40 06 00 01 01")), null);
	assert.equal(decode(bytes("aa 60 01 1e 40 00 00 01")), null);
});

test("reads battery levels and charging", () => {
	assert.deepEqual(parseBattery(new Uint8Array([3, 2, 80, 3, 0x80 | 75, 4, 100])), [
		{ name: "Left", level: 80, charging: false },
		{ name: "Right", level: 75, charging: true },
		{ name: "Case", level: 100, charging: false },
	]);
});
