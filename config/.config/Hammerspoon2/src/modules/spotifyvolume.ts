// Option + volume keys change Spotify's own volume.

import type { ModuleDefinition } from "../types.ts";
import { hud } from "../lib/hud.ts";
import { notifyError } from "../lib/notify.ts";

const STEP = 7;
const DELTAS: Record<string, number> = { SOUND_UP: STEP, SOUND_DOWN: -STEP };

const volumeScript = (delta: number) => `
tell application "Spotify"
	set newVolume to (sound volume as integer) + (${delta})
	if newVolume < 0 then set newVolume to 0
	if newVolume > 100 then set newVolume to 100
	set sound volume to newVolume
	return newVolume
end tell`;

export default {
	id: "spotifyvolume",
	name: "Spotify Volume",
	symbol: "speaker.wave.2",
	description: "Option + volume keys change Spotify’s own volume",
	enabledByDefault: true,
	needsAccessibility: true,
	create() {
		let tap: HSEventTap | null = null;
		/** Keys whose release must be swallowed too */
		const held: Set<string> = new Set();
		let pending = 0;
		let applying = false;

		/** Holding the key down is faster than AppleScript, so presses add up while one change is applied. */
		async function applyPending() {
			if (applying) return;
			applying = true;
			while (pending !== 0) {
				const delta = pending;
				pending = 0;
				const { success, result, raw } = await hs.osascript.applescript(volumeScript(delta));
				if (!success) {
					pending = 0;
					notifyError("Could not change Spotify’s volume", raw);
					break;
				}
				const volume = Number(result);
				hud.show({
					title: `Spotify  ${volume}%`,
					symbol: volume === 0 ? "speaker.slash.fill" : volume < 50 ? "speaker.wave.1.fill" : "speaker.wave.3.fill",
					color: "#1DB954",
					level: volume / 100,
				});
			}
			applying = false;
		}

		function handle(event: HSEventTapEvent) {
			const { key, isDown } = event.systemKey ?? { key: "", isDown: false };
			const delta = DELTAS[key];
			if (!delta) return hs.eventtap.emit;
			// Swallow the matching release even if Option was let go first.
			if (!isDown) return held.delete(key) ? hs.eventtap.consume : hs.eventtap.emit;

			const { flags } = event;
			const onlyOption = flags.includes("alt") && !["cmd", "ctrl", "shift"].some((mod) => flags.includes(mod));
			if (!onlyOption || !hs.application.matchingBundleID("com.spotify.client")) return hs.eventtap.emit;
			held.add(key);
			pending += delta;
			applyPending();
			return hs.eventtap.consume;
		}

		return {
			start() {
				tap = hs.eventtap.addWatcher([hs.eventtap.eventTypes.systemDefined], handle);
				if (!tap) throw new Error("Could not watch the volume keys. Check Accessibility access.");
				tap.start();
			},
			stop() {
				if (tap) hs.eventtap.removeWatcher(tap);
				tap = null;
				held.clear();
			},
		};
	},
} satisfies ModuleDefinition;
