// What is saved for each module: whether it is on, its shortcuts and its own settings.

import type { Keys, ModuleDefinition, Setting } from "../types.ts";
import { STATE_DIR, ensurePrivateDir, readJSON, writeJSON } from "../lib/files.ts";

const DIR = `${STATE_DIR}/settings`;

export function loadSettings({ id, enabledByDefault }: ModuleDefinition) {
	ensurePrivateDir(STATE_DIR);
	ensurePrivateDir(DIR);
	const path = `${DIR}/${id}.json`;
	const data = { hotkeys: {}, settings: {}, ...readJSON(path) };

	const setting = <T>(record: Record<string, any>, key: string, fallback: T): Setting<T> => ({
		get value() {
			return record[key] ?? fallback;
		},
		set value(value) {
			record[key] = value;
			writeJSON(path, data);
		},
		get isSaved() {
			return record[key] !== undefined;
		},
		reset() {
			delete record[key];
			writeJSON(path, data);
		},
	});

	return {
		enabled: setting(data, "enabled", enabledByDefault),
		keys: (shortcut: string, fallback: Keys) => setting(data.hotkeys, shortcut, fallback),
		setting: <T>(key: string, fallback: T) => setting(data.settings, key, fallback),
	};
}
