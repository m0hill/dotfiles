// Notices a modifier key pressed and released on its own.

import type { Lifetime } from "./lifetime.ts";

/** Each key, with the flags macOS sets while it alone is down */
const FLAGS = { fn: ["fn"], rightAlt: ["alt", "rightAlt"] };
const MAX_SECONDS = 0.5;

/** @returns Stops watching */
export function onModifierTap(lifetime: Lifetime, key: keyof typeof FLAGS, action: () => void) {
	const own = [...FLAGS[key], "capslock"];
	let downAt: number | null = null;
	/** Something else was pressed meanwhile, so this one was a normal modifier. */
	let used = false;

	return lifetime.watchEvents(
		["flagsChanged", "keyDown", "systemDefined", "leftMouseDown", "rightMouseDown"],
		(event) => {
			if (event.name !== "flagsChanged") {
				// Media keys are system events, but not all system events are keys.
				if (event.name !== "systemDefined" || event.systemKey) used = true;
				return undefined;
			}
			const now = hs.timer.secondsSinceEpoch();
			const others = event.flags.some((flag) => !own.includes(flag));
			if (event.flags.includes(key)) {
				if (downAt === null) {
					downAt = now;
					used = false;
				}
				used ||= others;
				return undefined;
			}
			const tapped = downAt !== null && !used && !others && now - downAt <= MAX_SECONDS;
			downAt = null;
			// Act once the release has left the tap.
			if (tapped) hs.timer.doAfter(0, () => lifetime.isActive() && action());
			return undefined;
		},
		{ listenOnly: true },
	);
}
