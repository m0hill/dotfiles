// Synced lyrics for the song playing in Spotify, in an overlay that can be dragged anywhere.

import type { ModuleDefinition } from "../../types.ts";
import { lineAt, parseLRC, type Line } from "./lrc.ts";

export type Track = {
	name: string;
	artist: string;
	playing: boolean;
	position: number;
	at: number;
};

const SPOTIFY = "com.spotify.client";
const SPOTIFY_EVENT = "com.spotify.client.PlaybackStateChanged";
const SIZE = { w: 600, h: 170 };
const [MIN_SCALE, MAX_SCALE, SCALE_STEP] = [0.6, 4, 0.1];
// Seeking and drift aren't announced, so check the position now and then.
const RESYNC_SECONDS = 10;
const LINE_FADE_SECONDS = 0.25;

const TRACK_SCRIPT = `
tell application "Spotify"
	if player state is stopped then return {"", "", "stopped", 0}
	return {name of current track, artist of current track, player state as string, player position}
end tell`;

// Element positions in the canvas
const [INFO, CURRENT, NEXT] = [1, 2, 3];

export default {
	id: "lyrics",
	name: "Lyrics",
	symbol: "music.note.list",
	description: "Synced lyrics for the song playing in Spotify",
	enabledByDefault: false,
	create(context) {
		let canvas: HSCanvas | null = null;
		let track: Track | null = null;
		let song: string | null = null;
		let lines: Line[] = [];
		let message = "";
		let shownLine: string | null = null;
		let lineTimer: HSTimer | null = null;
		let resyncTimer: HSTimer | null = null;
		let dragTap: HSEventTap | null = null;
		let stopped = true;

		const visible = () => context.get("visible", true);
		const scale = () => context.get("scale", 1);

		function frame(): { x: number; y: number; w: number; h: number } {
			const saved = context.get("frame", null as { x: number; y: number; w: number; h: number } | null);
			const onScreen =
				saved &&
				hs.screen.all().some(({ frame: screen }) => {
					const [x, y] = [saved.x + saved.w / 2, saved.y + saved.h / 2];
					return x >= screen.x && x <= screen.x + screen.w && y >= screen.y && y <= screen.y + screen.h;
				});
			if (saved && onScreen) return saved;
			const screen = (hs.screen.main() ?? hs.screen.all()[0]).frame;
			const [w, h] = [SIZE.w * scale(), SIZE.h * scale()];
			return {
				x: screen.x + (screen.w - w) / 2,
				y: screen.y + screen.h - h - 100,
				w,
				h,
			};
		}

		function createCanvas(): HSCanvas {
			const size = scale();
			const text = {
				type: "text",
				text: "",
				textAlignment: "center",
				textLineBreak: "truncateTail",
			} as const;
			const created = hs.canvas
				.create(frame())
				.level("floating")
				.behaviorList(["canJoinAllSpaces", "stationary", "fullScreenAuxiliary"])
				.clickActivating(false);
			created.appendElements([
				{
					type: "rectangle",
					action: "fill",
					roundedRectRadii: 22 * size,
					fillColor: { white: 0.07, alpha: 0.72 },
					trackMouseDown: true,
				},
				{
					...text,
					textSize: 13 * size,
					textWeight: "medium",
					textColor: { white: 1, alpha: 0.5 },
					frame: { x: "5%", y: "10%", w: "90%", h: "16%" },
				},
				{
					...text,
					textSize: 26 * size,
					textWeight: "bold",
					textColor: { white: 1 },
					textLineBreak: "wordWrap",
					frame: { x: "5%", y: "29%", w: "90%", h: "44%" },
				},
				{
					...text,
					textSize: 17 * size,
					textWeight: "medium",
					textColor: { white: 1, alpha: 0.55 },
					frame: { x: "5%", y: "74%", w: "90%", h: "18%" },
				},
			]);
			created.mouseCallback((_canvas, name) => {
				if (name === "mouseDown") startDrag(created);
			});
			return created;
		}

		function startDrag(target: HSCanvas) {
			const start = target.frame();
			const from = hs.eventtap.mouseLocation();
			const { leftMouseDragged, leftMouseUp } = hs.eventtap.eventTypes;
			endDrag();
			dragTap = hs.eventtap.addWatcher(
				[leftMouseDragged, leftMouseUp],
				(event) => {
					const now = hs.eventtap.mouseLocation();
					const moved = {
						...start,
						x: start.x + now.x - from.x,
						y: start.y + now.y - from.y,
					};
					target.setFrame(moved);
					if (event.name === "leftMouseUp") {
						context.set("frame", moved);
						hs.timer.doAfter(0, endDrag);
					}
					return undefined;
				},
				true,
			);
			dragTap?.start();
		}

		function endDrag() {
			if (dragTap) hs.eventtap.removeWatcher(dragTap);
			dragTap = null;
		}

		/** Draws the current line, and sets a timer for the next one. */
		function render() {
			lineTimer?.stop();
			if (stopped || !track?.playing || !visible()) {
				canvas?.hide(LINE_FADE_SECONDS);
				return;
			}
			const target = (canvas ??= createCanvas());
			const position = track.position + (hs.timer.secondsSinceEpoch() - track.at);
			const index = lineAt(lines, position);
			const line = message || (index >= 0 ? lines[index].text || "♪" : "♪");
			const next = message ? undefined : lines[index + 1];

			target.setElementAttribute(INFO, "text", `${track.name} — ${track.artist}`);
			target.setElementAttribute(NEXT, "text", next?.text ?? "");
			target.setElementAttribute(CURRENT, "text", line);
			const key = `${song}:${index}:${message}`;
			if (key !== shownLine) {
				shownLine = key;
				target.setElementAttribute(CURRENT, "textColor", {
					white: 1,
					alpha: 0.25,
				});
				hs.canvas.animate({ duration: LINE_FADE_SECONDS }, () => {
					target.setElementAttribute(CURRENT, "textColor", {
						white: 1,
						alpha: 1,
					});
				});
			}
			target.show();
			if (next) lineTimer = hs.timer.doAfter(Math.max(0.05, next.time - position), render);
		}

		async function loadLyrics(current: Track) {
			const key = song;
			lines = [];
			message = "Finding lyrics…";
			render();
			const query = `track_name=${encodeURIComponent(current.name)}&artist_name=${encodeURIComponent(current.artist)}`;
			const response = await hs.http.get(`https://lrclib.net/api/get?${query}`);
			if (song !== key) return; // another song started meanwhile
			if (response.status === 200) {
				lines = parseLRC(JSON.parse(response.body).syncedLyrics);
				message = lines.length > 0 ? "" : "No synced lyrics for this song";
			} else {
				message = response.status === 404 ? "No lyrics for this song" : "Lyrics are unavailable";
				if (response.status !== 404) context.log(`lrclib.net answered ${response.status}`);
			}
			render();
		}

		async function sync() {
			if (stopped) return;
			const running = hs.application.matchingBundleID(SPOTIFY) !== null;
			const answer = running ? await hs.osascript.applescript(TRACK_SCRIPT) : null;
			if (stopped) return;
			const [name, artist, playerState, position] = answer?.success ? answer.result : ["", "", "stopped", 0];
			track = name
				? {
						name,
						artist,
						playing: playerState === "playing",
						position,
						at: hs.timer.secondsSinceEpoch(),
					}
				: null;
			const next = track ? `${name}\n${artist}` : null;
			if (track && next !== song) {
				song = next;
				loadLyrics(track).catch((error) => {
					message = "Lyrics are unavailable";
					context.log(String(error));
					render();
				});
			} else {
				song = next;
				render();
			}
			resyncTimer?.stop();
			if (track?.playing) resyncTimer = hs.timer.doAfter(RESYNC_SECONDS, sync);
		}

		/** Resizes the overlay about its centre. */
		function setScale(value: number) {
			const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 10) / 10));
			const old = canvas?.frame() ?? frame();
			const [w, h] = [SIZE.w * next, SIZE.h * next];
			context.set("scale", next);
			context.set("frame", {
				x: old.x + (old.w - w) / 2,
				y: old.y + (old.h - h) / 2,
				w,
				h,
			});
			canvas?.destroy();
			canvas = null;
			render();
		}

		return {
			start() {
				stopped = false;
				hs.distributednotifications.on(SPOTIFY_EVENT, sync);
				sync();
			},
			stop() {
				stopped = true;
				hs.distributednotifications.off(SPOTIFY_EVENT, sync);
				lineTimer?.stop();
				resyncTimer?.stop();
				endDrag();
				canvas?.destroy();
				canvas = null;
			},
			status: () => (track?.playing ? track.name : null),
			menu: () => [
				{
					title: "Show Overlay",
					checked: visible(),
					fn: () => {
						context.set("visible", !visible());
						render();
					},
				},
				{ title: "-" },
				{
					title: `Larger`,
					disabled: scale() >= MAX_SCALE,
					fn: () => setScale(scale() + SCALE_STEP),
				},
				{
					title: `Smaller`,
					disabled: scale() <= MIN_SCALE,
					fn: () => setScale(scale() - SCALE_STEP),
				},
				{
					title: `Reset Size (now ${Math.round(scale() * 100)}%)`,
					disabled: scale() === 1,
					fn: () => setScale(1),
				},
				{
					title: "Reset Position",
					fn: () => {
						context.set("frame", undefined);
						canvas?.setFrame(frame());
					},
				},
			],
		};
	},
} satisfies ModuleDefinition;
