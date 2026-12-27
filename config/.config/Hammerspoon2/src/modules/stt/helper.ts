// Runs stt-helper, the Swift program that transcribes with Parakeet Ultra. See stt/README.md to build it.

import { HOME } from "../../lib/files.ts";

// The helper keeps its model beside itself, at a path built into it.
const HELPER = `${HOME}/Library/Application Support/Hammerspoon/STT/bin/stt-helper`;
const RESULT = /__STT_JSON_B64__([A-Za-z0-9+/=]+)/g;

export type HelperResult = {
	ok: boolean;
	text?: string;
	error?: string;
	helperReady?: boolean;
	modelAvailable?: boolean;
};

const missing = (): HelperResult => ({
	ok: false,
	helperReady: false,
	modelAvailable: false,
	error: "stt-helper is not installed",
});

/** The helper prints its result as marked base64, because the libraries it uses print to stdout too. */
function parseResult(output: string, exitCode: number): HelperResult {
	const encoded = [...output.matchAll(RESULT)].pop()?.[1];
	const json = encoded && hs.hashing.base64Decode(encoded);
	if (json) return JSON.parse(json);
	return {
		ok: false,
		error: output.trim().slice(-300) || `stt-helper stopped with exit code ${exitCode}`,
	};
}

/** Starts the helper. `result` always resolves, with `ok: false` when something went wrong. */
export function runHelper(args: string[]): {
	task: HSTask | null;
	result: Promise<HelperResult>;
} {
	if (!hs.fs.exists(HELPER)) return { task: null, result: Promise.resolve(missing()) };
	let output = "";
	let finish: (result: HelperResult) => void = () => {};
	const result: Promise<HelperResult> = new Promise((resolve) => {
		finish = resolve;
	});
	const task = hs.task.create(
		HELPER,
		args,
		(exitCode, _reason, launchError) => finish(launchError ? { ok: false, error: launchError } : parseResult(output, exitCode)),
		null,
		(_stream, data) => {
			output += data;
		},
	);
	task.start();
	return { task, result };
}
