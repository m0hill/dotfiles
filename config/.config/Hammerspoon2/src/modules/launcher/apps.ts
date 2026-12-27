// The installed applications, most used first.

import type { ModuleContext } from "../../types.ts";
import { basename, expand } from "../../lib/files.ts";

const FINDER = "/System/Library/CoreServices/Finder.app";
const APP_FOLDERS = ["/Applications", "~/Applications", "/System/Applications"];
const SCAN_DEPTH = 3;
const MAX_USAGE_ENTRIES = 200;
const ALIASES: Record<string, string[]> = {
	"System Settings": ["settings", "preferences", "system preferences", "prefs"],
};

export type App = { title: string; path: string; aliases?: string[] };
export type Usage = Record<string, { count: number; lastUsed: number; name: string }>;

function scan(folder: string, depth: number, apps: Map<string, App>) {
	for (const entry of hs.fs.list(folder) ?? []) {
		if (entry.startsWith(".")) continue;
		const path = `${folder}/${entry}`;
		if (entry.endsWith(".app")) addApp(path, apps);
		else if (depth < SCAN_DEPTH && hs.fs.isDirectory(path)) scan(path, depth + 1, apps);
	}
}

function addApp(path: string, apps: Map<string, App>) {
	const title = basename(path).replace(/\.app$/, "");
	apps.set(path, { title, path, aliases: ALIASES[title] });
}

export function createApps(context: ModuleContext) {
	const usage = (): Usage => context.get("appUsage", {});
	let sorted: App[] = [];

	return {
		/** Finds newly installed apps and puts the most used first. */
		refresh() {
			const apps: Map<string, App> = new Map();
			addApp(FINDER, apps);
			for (const folder of APP_FOLDERS) scan(expand(folder), 1, apps);
			const used = usage();
			sorted = [...apps.values()].sort(
				(a, b) =>
					(used[b.path]?.count ?? 0) - (used[a.path]?.count ?? 0) ||
					(used[b.path]?.lastUsed ?? 0) - (used[a.path]?.lastUsed ?? 0) ||
					a.title.localeCompare(b.title),
			);
		},
		all: () => sorted,
		recordUse(app: App) {
			const entry = {
				count: (usage()[app.path]?.count ?? 0) + 1,
				lastUsed: Math.floor(Date.now() / 1000),
				name: app.title,
			};
			const entries = Object.entries({ ...usage(), [app.path]: entry });
			entries.sort(([, a], [, b]) => b.lastUsed - a.lastUsed);
			context.set("appUsage", Object.fromEntries(entries.slice(0, MAX_USAGE_ENTRIES)));
		},
		resetUsage: () => context.set("appUsage", undefined),
	};
}
