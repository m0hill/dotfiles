// Formatting and recording of keyboard shortcuts.

import type { Hotkey } from "../types.ts";
import { hud } from "./hud.ts";

const SYMBOLS: Record<string, string> = { ctrl: "⌃", alt: "⌥", shift: "⇧", cmd: "⌘" };
const KEY_NAMES: Record<string, string> = {
	return: "↩",
	left: "←",
	right: "→",
	up: "↑",
	down: "↓",
	tab: "⇥",
	space: "Space",
	delete: "⌫",
	escape: "⎋",
};
const RECORD_SECONDS = 8;

let cancelCurrent: (() => void) | null = null;

export function format(hotkey: Hotkey) {
	const mods = Object.keys(SYMBOLS).filter((mod) => hotkey.mods.includes(mod));
	return mods.map((mod) => SYMBOLS[mod]).join("") + (KEY_NAMES[hotkey.key] ?? hotkey.key.toUpperCase());
}

/**
 * Waits for the user to press a new shortcut. Escape, or not pressing one in time, cancels.
 * @param title What the shortcut is for
 * @param done Called once
 */
export function record(title: string, done: (hotkey: Hotkey | null) => void) {
	cancelCurrent?.();

	const finish = (hotkey: Hotkey | null) => {
		if (cancelCurrent !== cancel) return;
		cancelCurrent = null;
		timer.stop();
		if (tap) hs.eventtap.removeWatcher(tap);
		hud.hide();
		done(hotkey);
	};
	const cancel = () => finish(null);

	const tap = hs.eventtap.addWatcher([hs.eventtap.eventTypes.keyDown], (event) => {
		const mods = Object.keys(SYMBOLS).filter((mod) => event.flags.includes(mod));
		const key = hs.keycodes.names[event.keyCode];
		if (key === "escape" && mods.length === 0) {
			cancel();
		} else if (key && (mods.some((mod) => mod !== "shift") || /^f\d+$/.test(key))) {
			finish({ mods, key });
		} else {
			hud.show({ ...prompt, subtitle: "Include ⌘, ⌥ or ⌃" });
		}
		return hs.eventtap.consume;
	});
	const timer = hs.timer.doAfter(RECORD_SECONDS, cancel);
	const prompt = {
		symbol: "keyboard",
		title: "Press a shortcut",
		subtitle: `${title} · Esc to cancel`,
		color: "#0A84FF",
		seconds: RECORD_SECONDS,
	};

	cancelCurrent = cancel;
	tap?.start();
	hud.show(prompt);
}

export const cancelRecording = () => cancelCurrent?.();
