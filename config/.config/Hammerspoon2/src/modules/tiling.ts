// Halves or full on the big screen, always full on the laptop.

import type { ModuleDefinition } from "../types.ts";
// Apps such as terminals snap to their own size increments, so frames only match approximately.
const TOLERANCE = 20;
// Wait for a window to stop moving, and the mouse to be released, before making it full.
const SETTLE_SECONDS = 0.3;
// macOS moves windows off a disconnected screen after it announces the change.
const SCREEN_CHANGE_SECONDS = 1;

export type Slot = "full" | "left" | "right";

const SLOTS = ["full", "left", "right"] as const;

/** The built-in screen, and the largest external one. */
function screens() {
	const all = hs.screen.all();
	const area = (screen: HSScreen) => screen.fullFrame.w * screen.fullFrame.h;
	const laptop = all.find((screen) => screen.name.startsWith("Built-in"));
	const [big] = all.filter((screen) => screen !== laptop).sort((a, b) => area(b) - area(a));
	return { laptop, big };
}

const isOn = (win: HSWindow, screen: HSScreen | undefined) => screen !== undefined && win.screen?.id === screen.id;

const eligible = (win: HSWindow) =>
	win.isStandard && win.isVisible && !win.isMinimized && !win.isFullscreen && win.axElement().isAttributeSettable("AXSize");

function slotFrame(screen: HSScreen, slot: Slot) {
	const { x, y, w, h } = screen.frame;
	const half = Math.floor(w / 2);
	if (slot === "left") return new HSRect(x, y, half, h);
	if (slot === "right") return new HSRect(x + half, y, w - half, h);
	return new HSRect(x, y, w, h);
}

const near = (a: HSRect | null, b: HSRect) =>
	a !== null && (["x", "y", "w", "h"] as const).every((side) => Math.abs(a[side] - b[side]) <= TOLERANCE);

export default {
	id: "tiling",
	name: "Tiling",
	symbol: "rectangle.split.2x1",
	description: "Halves or full on the big screen, always full on the laptop",
	enabledByDefault: true,
	needsAccessibility: true,
	hotkeys: [
		{
			action: "full",
			title: "Full",
			default: { mods: ["ctrl", "alt"], key: "return" },
		},
		{
			action: "left",
			title: "Big Screen, Left Half",
			default: { mods: ["ctrl", "alt"], key: "left" },
		},
		{
			action: "right",
			title: "Big Screen, Right Half",
			default: { mods: ["ctrl", "alt"], key: "right" },
		},
		{
			action: "up",
			title: "Move to Big Screen",
			default: { mods: ["ctrl", "alt"], key: "up" },
		},
		{
			action: "down",
			title: "Move to Laptop",
			default: { mods: ["ctrl", "alt"], key: "down" },
		},
	],
	create() {
		let filter: HSWindowFilter | null = null;
		let screenTimer: HSTimer | null = null;
		const settling: Map<number, HSTimer> = new Map();
		/** Where each window last was on the big screen */
		const lastBigSlot: Map<number, Slot> = new Map();

		function place(win: HSWindow, screen: HSScreen, slot: Slot) {
			if (screen.id === screens().big?.id) lastBigSlot.set(win.id, slot);
			const target = slotFrame(screen, slot);
			if (near(win.frame, target)) return;
			// Moving first keeps the source screen's size limits from clamping the new frame.
			if (!isOn(win, screen)) win.position = target.origin;
			win.moveAndResize(target, 0);
		}

		const onFocusedWindow = (action: (win: HSWindow) => void) => () => {
			const win = hs.window.focusedWindow();
			if (win && eligible(win)) action(win);
		};

		const half = (slot: Slot) =>
			onFocusedWindow((win) => {
				const { big } = screens();
				if (big && isOn(win, big)) place(win, big, slot);
			});

		function fillIfOnLaptop(win: HSWindow | null) {
			if (!win) return;
			const { id } = win;
			settling.get(id)?.stop();
			settling.set(
				id,
				hs.timer.doAfter(SETTLE_SECONDS, () => {
					settling.delete(id);
					if (Object.values(hs.eventtap.checkMouseButtons()).some(Boolean)) return fillIfOnLaptop(win);
					const { laptop } = screens();
					if (laptop && isOn(win, laptop) && eligible(win)) place(win, laptop, "full");
				}),
			);
		}

		function forget(win: HSWindow | null) {
			if (!win) return;
			settling.get(win.id)?.stop();
			settling.delete(win.id);
			lastBigSlot.delete(win.id);
		}

		function screensChanged() {
			screenTimer?.stop();
			screenTimer = hs.timer.doAfter(SCREEN_CHANGE_SECONDS, () => filter?.windows().forEach(fillIfOnLaptop));
		}

		return {
			start() {
				filter = hs.windowfilter.create() as HSWindowFilter;
				filter.on("windowCreated", fillIfOnLaptop);
				filter.on("windowMoved", fillIfOnLaptop);
				filter.on("windowUnminimized", fillIfOnLaptop);
				filter.on("windowDestroyed", forget);
				hs.screen.on("change", screensChanged);
				filter.windows().forEach(fillIfOnLaptop);
			},
			stop() {
				hs.screen.off("change", screensChanged);
				screenTimer?.stop();
				filter?.off("windowCreated", fillIfOnLaptop);
				filter?.off("windowMoved", fillIfOnLaptop);
				filter?.off("windowUnminimized", fillIfOnLaptop);
				filter?.off("windowDestroyed", forget);
				filter = null;
				for (const timer of settling.values()) timer.stop();
				settling.clear();
				lastBigSlot.clear();
			},
			actions: {
				full: onFocusedWindow((win) => {
					if (win.screen) place(win, win.screen, "full");
				}),
				left: half("left"),
				right: half("right"),
				up: onFocusedWindow((win) => {
					const { laptop, big } = screens();
					if (big && isOn(win, laptop)) place(win, big, lastBigSlot.get(win.id) ?? "full");
				}),
				down: onFocusedWindow((win) => {
					const { laptop, big } = screens();
					if (!laptop || !big || !isOn(win, big)) return;
					const slot = SLOTS.find((name) => near(win.frame, slotFrame(big, name)));
					if (slot) lastBigSlot.set(win.id, slot);
					place(win, laptop, "full");
				}),
			},
		};
	},
} satisfies ModuleDefinition;
