import { expect, test } from "bun:test";
import { CONTROLS } from "../src/modules/nothingear/controls.ts";
import { decode, encode, parseBattery, replyTo } from "../src/modules/nothingear/protocol.ts";

const bytes = (hex: string) => new Uint8Array(hex.split(" ").map((byte) => Number.parseInt(byte, 16)));

const control = (id: string) => CONTROLS.find((candidate) => candidate.id === id)!;
const noise = control("noise");

// These frames were exchanged with real earbuds.
test("encodes commands with their checksum", () => {
	const transparency = noise.options.find(({ title }) => title === "Transparency")!;
	expect(encode(noise.change, transparency.payload)).toStrictEqual(bytes("55 60 01 0f f0 03 00 01 01 07 00 fa 77"));
	expect(encode(noise.query.command, noise.query.payload)).toStrictEqual(bytes("55 60 01 1e c0 01 00 01 03 9c 89"));
});

test("decodes a reply, which has no checksum", () => {
	const frame = decode(bytes("55 60 01 1e 40 06 00 01 01 07 00 02 01 00"));
	expect(frame?.command).toBe(replyTo(noise.query.command));
	expect(noise.read(frame!.payload)).toBe(7);
});

test("ignores cut-off frames and other data", () => {
	expect(decode(bytes("55 60 01 1e 40 06 00 01 01"))).toBe(null);
	expect(decode(bytes("aa 60 01 1e 40 00 00 01"))).toBe(null);
});

test("reads battery levels and charging", () => {
	expect(parseBattery(new Uint8Array([3, 2, 80, 3, 0x80 | 75, 4, 100]))).toStrictEqual([
		{ name: "Left", level: 80, charging: false },
		{ name: "Right", level: 75, charging: true },
		{ name: "Case", level: 100, charging: false },
	]);
});

test("reads bass boost as its level, or 0 while it is off", () => {
	const { read, options } = control("bass");
	const titleOf = (reply: number[]) => options.find(({ value }) => value === read(new Uint8Array(reply)))?.title;
	expect([titleOf([1, 10]), titleOf([0, 10])]).toStrictEqual(["Level 10", "Off"]);
});
