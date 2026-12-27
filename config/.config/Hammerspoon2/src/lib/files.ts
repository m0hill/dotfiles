// Runtime state lives outside the dotfiles repo, because it includes clipboard contents.

export const HOME = hs.fs.homeDirectory().replace(/\/+$/, "");
export const STATE_DIR = `${HOME}/.local/state/hammerspoon2`;

export const expand = (path: string) => (path === "~" || path.startsWith("~/") ? HOME + path.slice(1) : path);

export const abbreviate = (path: string) => (path === HOME || path.startsWith(`${HOME}/`) ? `~${path.slice(HOME.length)}` : path);

export const basename = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path;

/** Creates a directory only this user can read. */
export function ensurePrivateDir(path: string) {
	if (!hs.fs.isDirectory(path) && !hs.fs.mkdir(path)) throw new Error(`Could not create ${path}`);
	hs.fs.setPermissions(path, 0o700);
}

export function readBytes(path: string) {
	const file = hs.fs.open(path, "r");
	const bytes = file?.readBytes() ?? null;
	file?.close();
	return bytes;
}

/** @returns The parsed contents, or null if the file is missing or isn't valid JSON */
export function readJSON(path: string): any {
	if (!hs.fs.isFile(path)) return null;
	try {
		return JSON.parse(hs.fs.read(path) ?? "");
	} catch (error) {
		console.error(`${path} is not valid JSON: ${error}`);
		return null;
	}
}

/** Replaces the file atomically, so a crash can't leave half of it. */
export function writeJSON(path: string, value: unknown) {
	if (!hs.fs.write(path, JSON.stringify(value, null, 2))) {
		throw new Error(`Could not write ${path}: ${hs.fs.lastError?.message ?? "unknown error"}`);
	}
}
