// Finds files by name with fd, as the user types.

import { HOME, basename, expand } from "../../lib/files.ts";

const FD_PATHS = ["/opt/homebrew/bin/fd", "/usr/local/bin/fd", "~/.local/bin/fd", "~/.cargo/bin/fd"];
const ROOTS = ["~/Desktop", "~/Documents", "~/Downloads", "~/dev", "~/Developer", "~/Projects", "~/Workspace", "~/Work"];
const EXCLUDES = [
	".git",
	"node_modules",
	"Library",
	"Applications",
	"*.app",
	"Music",
	"Movies",
	"Pictures",
	".Trash",
	"dist",
	"build",
	"target",
	".next",
];
const MIN_QUERY = 2;
const DEBOUNCE_SECONDS = 0.12;
const TIMEOUT_SECONDS = 2;
const MAX_DEPTH = 8;
const MAX_RESULTS = 20;

export type FoundFile = { title: string; path: string };

export function createFileSearch(onResults: () => void) {
	const fd = FD_PATHS.map(expand).find((path) => hs.fs.exists(path));
	let results: FoundFile[] = [];
	let debounce: HSTimer | null = null;
	let timeout: HSTimer | null = null;
	let running: HSTask | null = null;

	function cancel() {
		debounce?.stop();
		timeout?.stop();
		const task = running;
		running = null; // its output is ignored from here on
		task?.terminate();
	}

	function start(query: string) {
		if (!fd) return;
		const roots = ROOTS.map(expand).filter((root) => hs.fs.isDirectory(root));
		const args = [
			...["--absolute-path", "--color", "never", "--fixed-strings", "--ignore-case", "--hidden"],
			...["--type", "file", "--type", "directory", "--type", "symlink"],
			...["--max-results", String(MAX_RESULTS), "--max-depth", String(MAX_DEPTH)],
			...EXCLUDES.flatMap((pattern) => ["--exclude", pattern]),
			...["--", query],
			...(roots.length > 0 ? roots : [HOME]),
		];
		let output = "";
		/** Shows what has been found so far. A full search can take 0.4 seconds, but matches turn up sooner. */
		function publish() {
			// The last line may still be incomplete.
			results = output
				.split("\n")
				.slice(0, -1)
				.map((path) => ({
					title: basename(path),
					path: path.replace(/\/$/, ""),
				}));
			onResults();
		}
		const task = hs.task.create(
			fd,
			args,
			() => {
				if (running !== task) return;
				running = null;
				timeout?.stop();
				publish();
			},
			null,
			(stream, data) => {
				if (stream !== "stdout" || running !== task) return;
				output += data;
				publish();
			},
		);
		running = task;
		task.start();
		// Whatever was found by then is still shown.
		timeout = hs.timer.doAfter(TIMEOUT_SECONDS, () => task.terminate());
	}

	return {
		available: fd !== undefined,
		results: () => results,
		search(query: string) {
			cancel();
			const trimmed = query.trim();
			if (trimmed.length < MIN_QUERY) results = [];
			else debounce = hs.timer.doAfter(DEBOUNCE_SECONDS, () => start(trimmed));
		},
		clear() {
			cancel();
			results = [];
		},
	};
}
