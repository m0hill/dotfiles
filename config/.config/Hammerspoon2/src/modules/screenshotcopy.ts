// Copies new macOS screenshots to the clipboard, as an image, a file and a path.

import type { ModuleDefinition } from "../types.ts";
import { HOME, abbreviate, basename, expand, readBytes } from "../lib/files.ts";
import { notifyError } from "../lib/notify.ts";

// screencapture marks its files with this, whatever they are named
const SCREENSHOT_ATTRIBUTE = "com.apple.metadata:kMDItemIsScreenCapture";
const IMAGE_FILE = /\.(png|jpe?g|tiff?|gif|heic|pdf)$/i;
const RECENT_SECONDS = 15;
// The path watcher can report a file a second late, so check the folder's modification date as well, which is cheap.
const POLL_SECONDS = 0.05;

async function screenshotFolder() {
	const configured = await hs.task
		.runAsync("/usr/bin/defaults", ["read", "com.apple.screencapture", "location"], { timeout: 5 })
		.then((result) => result.stdout.trim())
		.catch(() => ""); // exits 1 when the default location is in use
	return configured === "" ? `${HOME}/Desktop` : expand(configured).replace(/\/+$/, "");
}

function isNewScreenshot(path: string) {
	if (!IMAGE_FILE.test(path) || basename(path).startsWith(".")) return false;
	const attributes = hs.fs.attributes(path);
	if (attributes?.type !== "file") return false;
	if (hs.timer.secondsSinceEpoch() - attributes.creationDate > RECENT_SECONDS) return false;
	return (hs.fs.xattrList(path) ?? []).includes(SCREENSHOT_ATTRIBUTE);
}

export default {
	id: "screenshotcopy",
	name: "Screenshot Copy",
	symbol: "camera.viewfinder",
	description: "Copies new screenshots to the clipboard",
	enabledByDefault: true,
	create() {
		let watcher: HSPathWatcher | null = null;
		let folder: string | null = null;
		let generation = 0;
		let pollTimer: HSTimer | null = null;
		/** The folder's modification date and contents when it was last listed */
		let listedAt: number | undefined;
		let listed: Set<string> = new Set();
		const copied: Set<string> = new Set();

		function copy(path: string) {
			const file = { "public.file-url": hs.fs.urlFromPath(path), "public.utf8-plain-text": path };
			const isPNG = /\.png$/i.test(path);
			// Converting to PNG, which some apps insist on, can take 0.3 seconds. Until then, offer the file as it is.
			const original = isPNG || /\.jpe?g$/i.test(path) ? readBytes(path) : null;
			let written = hs.pasteboard.writeObjects(original ? { [isPNG ? "public.png" : "public.jpeg"]: original, ...file } : file);
			if (!isPNG || !original) {
				const change = hs.pasteboard.changeCount;
				const png = HSImage.fromPath(path)?.toUint8Array("png");
				// Leave the clipboard alone if something else was copied meanwhile.
				if (written && hs.pasteboard.changeCount !== change) return;
				written = !!png && hs.pasteboard.writeObjects({ "public.png": png, ...file });
			}
			if (!written) notifyError("Could not copy the screenshot", basename(path));
		}

		function consider(path: string) {
			if (copied.has(path) || !isNewScreenshot(path)) return;
			copied.add(path);
			copy(path);
		}

		/** Looks for new files, listing the folder only if it changed. */
		function scan() {
			if (!folder) return;
			const modified = hs.fs.attributes(folder)?.modificationDate;
			if (modified === listedAt) return;
			listedAt = modified;
			const names = hs.fs.list(folder) ?? [];
			const added = names.filter((name) => !listed.has(name));
			listed = new Set(names);
			for (const name of added) consider(`${folder}/${name}`);
		}

		function changed(paths: string[]) {
			scan();
			// Catches a file that wasn't marked as a screenshot yet when it was listed.
			for (const path of paths) consider(path);
		}

		async function watch() {
			unwatch();
			const current = generation;
			const next = await screenshotFolder();
			if (current !== generation) return; // stopped or restarted meanwhile
			folder = next;
			if (!hs.fs.isDirectory(next)) {
				notifyError("Screenshot folder is missing", abbreviate(next));
				return;
			}
			listedAt = hs.fs.attributes(next)?.modificationDate;
			listed = new Set(hs.fs.list(next) ?? []);
			watcher = hs.fs.createPathWatcher(next).setCallback(changed).start();
			pollTimer = hs.timer.doEvery(POLL_SECONDS, scan);
		}

		function unwatch() {
			generation += 1;
			watcher?.destroy();
			watcher = null;
			pollTimer?.stop();
			pollTimer = null;
			copied.clear();
		}

		return {
			start: watch,
			stop: unwatch,
			async prepareMenu() {
				// Follow the folder if it was changed in the Screenshot app.
				if ((await screenshotFolder()) !== folder) await watch();
			},
			menu: () => [
				{
					title: `Open ${folder ? abbreviate(folder) : "Folder"}`,
					disabled: !folder,
					fn: () => {
						if (folder) hs.urlevent.openURL(hs.fs.urlFromPath(folder));
					},
				},
			],
		};
	},
} satisfies ModuleDefinition;
