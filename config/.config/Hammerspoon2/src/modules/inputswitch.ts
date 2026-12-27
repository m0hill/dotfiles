// Tap Globe to switch between English and Japanese.

import type { ModuleDefinition } from "../types.ts";
import { hud } from "../lib/hud.ts";
import { notify } from "../lib/notify.ts";

const GLOBE_KEYCODE = 63;
const TAP_MAX_SECONDS = 0.5;
const VERIFY_SECONDS = 0.6;

const ENGLISH = {
	id: "com.apple.keylayout.ABC",
	glyph: "A",
	title: "English",
	subtitle: "ABC",
	color: "#0A84FF",
};
const JAPANESE = {
	id: "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese.Katakana",
	glyph: "カ",
	title: "Japanese",
	subtitle: "Katakana",
	color: "#FF453A",
};

const isJapanese = () => (hs.keycodes.currentSourceID() ?? "").startsWith("com.apple.inputmethod.Kotoeri");

export default {
	id: "inputswitch",
	name: "Input Switch",
	symbol: "globe",
	description: "Tap Globe to switch between English and Japanese",
	enabledByDefault: true,
	needsAccessibility: true,
	create(context) {
		let tap: HSEventTap | null = null;
		let verifyTimer: HSTimer | null = null;
		let globeDownAt: number | null = null;
		let globeUsed = false;

		function toggle() {
			const target = isJapanese() ? ENGLISH : JAPANESE;
			// Switch before drawing, so the next key is already in the new language.
			hs.keycodes.setSourceID(target.id);
			hud.show(target);
			verifyTimer?.stop();
			verifyTimer = hs.timer.doAfter(VERIFY_SECONDS, () => {
				const current = hs.keycodes.currentSourceID();
				if (current === target.id) return;
				context.log(`Input source stayed ${current}`);
				hud.warn("Didn’t switch", hs.eventtap.isSecureInputEnabled() ? "A password field blocks it" : `Still ${current}`);
			});
		}

		function handle(event: HSEventTapEvent) {
			if (event.name !== "flagsChanged" || event.keyCode !== GLOBE_KEYCODE) {
				// Any other key while Globe is held makes it a modifier rather than a tap.
				globeUsed = true;
				return undefined;
			}
			const now = hs.timer.secondsSinceEpoch();
			if (event.flags.includes("fn")) {
				globeDownAt = now;
				globeUsed = ["cmd", "alt", "ctrl", "shift"].some((mod) => event.flags.includes(mod));
				return undefined;
			}
			const tapped = globeDownAt !== null && !globeUsed && now - globeDownAt <= TAP_MAX_SECONDS;
			globeDownAt = null;
			// Switch once the release has left the tap.
			if (tapped) hs.timer.doAfter(0, toggle);
			return undefined;
		}

		async function checkSystemGlobeAction() {
			const usage = await hs.task
				.runAsync("/usr/bin/defaults", ["read", "com.apple.HIToolbox", "AppleFnUsageType"], { timeout: 5 })
				.then((result) => result.stdout.trim())
				.catch(() => null);
			if (tap && usage !== "0") {
				notify("Input Switch", "macOS also handles Globe taps. In Keyboard settings, set “Press 🌐 key to” to Do Nothing.");
			}
		}

		return {
			start() {
				const { flagsChanged, keyDown } = hs.eventtap.eventTypes;
				tap = hs.eventtap.addWatcher([flagsChanged, keyDown], handle, true);
				if (!tap) throw new Error("Could not watch the Globe key. Check Accessibility access.");
				tap.start();
				checkSystemGlobeAction();
			},
			stop() {
				if (tap) hs.eventtap.removeWatcher(tap);
				tap = null;
				verifyTimer?.stop();
			},
			status: () => (isJapanese() ? JAPANESE.title : ENGLISH.title),
			menu: () => [
				{
					title: `Switch to ${isJapanese() ? ENGLISH.title : JAPANESE.title}`,
					fn: toggle,
				},
			],
		};
	},
} satisfies ModuleDefinition;
