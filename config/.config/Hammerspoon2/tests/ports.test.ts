import assert from "node:assert/strict";
import { test } from "node:test";
import { parseListeners } from "../src/modules/ports/lsof.ts";

const OUTPUT = [
	...["p900", "cnode\\x20dev", "f12", "n[::1]:5173", "f13", "n127.0.0.1:5173"],
	...["p100", "cpostgres", "f5", "n127.0.0.1:5432"],
	...["p200", "crapportd", "f8", "n192.168.1.4:49200", "f9", "n*:80"],
	"",
].join("\n");

test("merges a process's addresses for one port, and sorts by port", () => {
	const listeners = parseListeners(OUTPUT, { allInterfaces: true });
	assert.deepEqual(
		listeners.map(({ port }) => port),
		[80, 5173, 5432, 49200],
	);
	assert.deepEqual(listeners[1], {
		pid: "900",
		process: "node dev",
		port: 5173,
		addresses: ["[::1]:5173", "127.0.0.1:5173"],
		host: "localhost",
	});
	assert.equal(listeners[3].host, "192.168.1.4");
});

test("hides listeners on other interfaces unless asked", () => {
	assert.deepEqual(
		parseListeners(OUTPUT, { allInterfaces: false }).map(({ port }) => port),
		[80, 5173, 5432],
	);
});
