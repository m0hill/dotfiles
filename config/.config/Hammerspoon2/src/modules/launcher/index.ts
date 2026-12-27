// Finds apps, files, clipboard history and emoji from one search field.

import type { ModuleDefinition } from "../../types.ts";
import { abbreviate } from "../../lib/files.ts";
import { hud } from "../../lib/hud.ts";
import { notifyError } from "../../lib/notify.ts";
import { createApps } from "./apps.ts";
import { createClipboard, imagePath, type Clip } from "./clipboard.ts";
import { searchEmoji, type Emoji, type EmojiUsage } from "./emoji.ts";
import { createFileSearch } from "./filesearch.ts";
import { createPreview } from "./preview.ts";
import { rank } from "./rank.ts";
import { createThumbnails } from "./thumbnails.ts";

export type Mode = "all" | "clipboard" | "emoji";
export type Row = HSChooserChoice & {
	kind: "app" | "file" | "clip" | "emoji" | "command" | "empty";
	id: string;
};

const MAX_APPS = 12;
const MAX_CLIPS = 30;
const MAX_FILES = 20;
const MAX_EMOJI = 40;
const MAX_EMOJI_USAGE = 200;
const EMOJI_ICON_SIZE = 32;
const EMOJI_WARM_UP_SECONDS = 2;
const CHOOSER_WIDTH = 640;
const PREVIEW_WIDTH = 440;
const PREVIEW_HEIGHT = 525;
const PREVIEW_GAP = 10;
const MAX_ROW_TEXT = 120;
// The app underneath has to get keyboard focus back before it can take ⌘V.
const PASTE_DELAY_SECONDS = 0.08;

const PLACEHOLDERS: Record<Mode, string> = {
	all: "Search apps, files and clipboard",
	clipboard: "Search clipboard history",
	emoji: "Search emoji by name or meaning",
};

function age(timestamp: number) {
	const seconds = Math.max(0, Date.now() / 1000 - timestamp);
	if (seconds < 60) return "just now";
	if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
	if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
	return `${Math.floor(seconds / 86400)} d ago`;
}

const clipID = (clip: Clip) => clip.imageFile ?? `${clip.type}:${clip.createdAt}:${clip.text.length}`;

const openPath = (path: string) =>
	hs.task.runAsync("/usr/bin/open", [path]).catch((error) => notifyError("Could not open it", error));

const revealPath = (path: string) =>
	hs.task.runAsync("/usr/bin/open", ["-R", path]).catch((error) => notifyError("Could not show it", error));

export default {
	id: "launcher",
	name: "Launcher",
	symbol: "magnifyingglass",
	description: "Finds apps, files, clipboard history and emoji",
	enabledByDefault: true,
	hotkeys: [
		{
			action: "open",
			title: "Open Launcher",
			default: { mods: ["cmd"], key: "space" },
		},
		{
			action: "clipboard",
			title: "Clipboard History",
			default: { mods: ["cmd", "shift"], key: "v" },
		},
		{
			action: "emoji",
			title: "Emoji",
			default: { mods: ["ctrl", "cmd"], key: "space" },
		},
	],
	create(context) {
		const apps = createApps(context);
		const files = createFileSearch(refreshRows);
		const clipboard = createClipboard({
			log: context.log,
			onChange() {
				loadThumbnails();
				refreshRows();
			},
		});
		const thumbnails = createThumbnails(refreshRows);
		const preview = createPreview();
		let chooser: HSChooser | null = null;
		let emojiCanvas: HSCanvas | null = null;
		let warmUpTimer: HSTimer | null = null;
		let mode: Mode = "all";
		let rows: Row[] = [];
		const icons: Map<string, HSImage | null> = new Map();

		/** The same image object each time, so an unchanged row isn't drawn or reported as a new one. */
		function icon(key: string, load: () => HSImage | null) {
			let image = icons.get(key);
			if (image === undefined) {
				image = load();
				icons.set(key, image);
			}
			return image ?? undefined;
		}

		const loadThumbnails = () => thumbnails.keep(clipboard.all().flatMap((clip) => imagePath(clip) ?? []));

		function clipIcon(clip: Clip) {
			const path = imagePath(clip);
			if (path) return thumbnails.get(path) ?? icon("photo", () => HSImage.fromSymbol("photo"));
			if (clip.type === "files" && clip.paths) {
				const [first] = clip.paths;
				return icon(first, () => HSImage.iconForFile(first));
			}
			const bundleID = clip.sourceBundleId;
			return bundleID ? icon(bundleID, () => HSImage.fromAppBundle(bundleID, "doc.on.clipboard")) : undefined;
		}

		const clipRow = (clip: Clip): Row => ({
			kind: "clip",
			id: clipID(clip),
			text: clip.text
				.slice(0, MAX_ROW_TEXT * 4)
				.replace(/\s+/g, " ")
				.trim()
				.slice(0, MAX_ROW_TEXT),
			subText: [clip.source, age(clip.createdAt)].filter(Boolean).join(" · "),
			image: clipIcon(clip),
		});

		const pathRow = (kind: "app" | "file", { title, path }: { title: string; path: string }): Row => ({
			kind,
			id: path,
			text: title,
			subText: abbreviate(path),
			image: icon(path, () => HSImage.iconForFile(path)),
		});

		const emojiUsage = (): EmojiUsage => context.get("emojiUsage", {});

		/** Reuses one canvas, because creating one takes longer than drawing on it. */
		function drawEmoji(emoji: string) {
			const [w, h] = [EMOJI_ICON_SIZE, EMOJI_ICON_SIZE];
			emojiCanvas ??= hs.canvas.create({ x: 0, y: 0, w, h });
			emojiCanvas.replaceElements([
				{ type: "text", text: emoji, textSize: w * 0.78, textAlignment: "center", frame: { x: 0, y: 0, w, h } },
			]);
			return emojiCanvas.imageFromCanvas();
		}

		const emojiRow = ({ emoji, name, words }: Emoji): Row => ({
			kind: "emoji",
			id: emoji,
			text: name[0].toUpperCase() + name.slice(1),
			subText: words.slice(0, 8).join(", "),
			image: icon(emoji, () => drawEmoji(emoji)),
		});

		const EMOJI_COMMAND = { title: "Search Emoji", aliases: ["emoji", "emoticon", "smiley"] };

		const commandRow = (): Row => ({
			kind: "command",
			id: "emoji",
			text: EMOJI_COMMAND.title,
			subText: "Or type : first",
			image: icon("command:emoji", () => HSImage.fromSymbol("face.smiling")),
			contextMenu: false,
		});

		/** What to look for among the emoji, or null when the query is for something else. */
		function emojiQuery(query: string) {
			if (mode === "emoji") return query;
			return mode === "all" && query.startsWith(":") ? query.slice(1) : null;
		}

		const emptyRow = (text: string): Row => ({ kind: "empty", id: "empty", text, valid: false, contextMenu: false });

		const emojiRows = (query: string) => searchEmoji(query, emojiUsage(), MAX_EMOJI).map(emojiRow);

		function buildRows(query: string) {
			const wanted = emojiQuery(query);
			if (wanted !== null) {
				rows = emojiRows(wanted);
				if (rows.length === 0) rows = [emptyRow("No matching emoji")];
				return rows;
			}
			const clips = clipboard.all().map((clip) => ({
				title: `${clip.text} ${clip.source ?? ""}`,
				hidden: clip.imageText,
				clip,
			}));
			if (mode === "clipboard") {
				rows = rank(query, clips, clips.length).map(({ item }) => clipRow(item.clip));
				if (rows.length === 0) {
					rows = [emptyRow(query.trim() ? "No matching clips" : "Clipboard history is empty")];
				}
				return rows;
			}
			const appRows = rank(query, apps.all(), MAX_APPS).map(({ item }) => pathRow("app", item));
			// Apps always come first, so a file or clip that appears late can't steal Return.
			const others = [
				...rank(query, clips, MAX_CLIPS).map(({ item, score }) => ({
					score: score + 40,
					row: clipRow(item.clip),
				})),
				...rank(query, files.results(), MAX_FILES).map(({ item, score }) => ({
					score,
					row: pathRow("file", item),
				})),
			].sort((a, b) => b.score - a.score);
			// Not for scattered letters, which score less than this.
			const [command] = query.trim().length > 1 ? rank(query, [EMOJI_COMMAND], 1) : [];
			if (command?.score > 7000) appRows.push(commandRow());
			rows = [...appRows, ...others.map(({ row }) => row)];
			return rows;
		}

		/** Rebuilds the rows after new results, keeping the selection on the row it was on. */
		function refreshRows() {
			if (!chooser?.isVisible) return;
			const selected = rows[chooser.selectedRow]?.id;
			chooser.refreshChoices();
			const row = rows.findIndex(({ id }) => id === selected);
			if (row > 0) chooser.selectedRow = row;
		}

		const clipFor = (row: HSChooserChoice) => clipboard.all().find((clip) => clipID(clip) === row.id);

		function copyClip(clip: Clip) {
			if (clipboard.write(clip)) return true;
			hud.warn("Could not copy it", "The clip may have been removed");
			return false;
		}

		function paste(clip: Clip) {
			if (!copyClip(clip)) return;
			hs.timer.doAfter(PASTE_DELAY_SECONDS, () => hs.eventtap.keyStroke(["cmd"], "v"));
		}

		/** Types the emoji rather than pasting it, so what is on the clipboard stays. */
		function insertEmoji(emoji: string) {
			const entries = Object.entries({
				...emojiUsage(),
				[emoji]: { count: (emojiUsage()[emoji]?.count ?? 0) + 1, lastUsed: Math.floor(Date.now() / 1000) },
			});
			entries.sort(([, a], [, b]) => b.lastUsed - a.lastUsed);
			context.set("emojiUsage", Object.fromEntries(entries.slice(0, MAX_EMOJI_USAGE)));
			hs.timer.doAfter(PASTE_DELAY_SECONDS, () => hs.eventtap.keyStrokes(emoji));
		}

		/** Return opens or pastes. With Option, it shows the file in Finder, or copies without pasting. */
		function choose(row: HSChooserChoice | null) {
			if (!row) return;
			const alternate = hs.eventtap.currentModifiers().includes("alt");
			if (row.kind === "command") {
				hs.timer.doAfter(0, () => toggle("emoji")); // once this one has closed
				return;
			}
			if (row.kind === "emoji") {
				if (!alternate) insertEmoji(row.id);
				else if (hs.pasteboard.writeString(row.id)) hud.success(`${row.id} copied`);
				return;
			}
			if (row.kind === "clip") {
				const clip = clipFor(row);
				if (!clip) return;
				if (!alternate) paste(clip);
				else if (copyClip(clip)) hud.success("Copied");
				return;
			}
			if (alternate) {
				revealPath(row.id);
				return;
			}
			if (row.kind === "app") apps.recordUse({ title: row.text, path: row.id });
			openPath(row.id);
		}

		function chooseFromMenu(row: HSChooserChoice, item: HSChooserMenuItem) {
			const clip = row.kind === "clip" ? clipFor(row) : undefined;
			const path = row.kind === "clip" ? clip && (imagePath(clip) ?? clip.paths?.[0]) : row.kind === "emoji" ? null : row.id;
			if (item.action === "delete") {
				if (clip) clipboard.remove(clip);
				return;
			}
			chooser?.hide();
			if (item.action === "reveal") {
				if (path) revealPath(path);
				else hud.warn("It has no file to show");
			} else if (clip ? copyClip(clip) : hs.pasteboard.writeString(row.id)) {
				hud.success(path && !clip ? "Path copied" : "Copied");
			}
		}

		function updatePreview(row: HSChooserChoice | null) {
			const clip = row?.kind === "clip" ? clipFor(row) : undefined;
			const frame = chooser?.frame;
			if (!clip || !frame) {
				preview.hide();
				return;
			}
			const screen = (hs.screen.main() ?? hs.screen.all()[0]).frame;
			const x = frame.x + frame.w + PREVIEW_GAP;
			const width = Math.min(PREVIEW_WIDTH, screen.x + screen.w - x - PREVIEW_GAP);
			const height = Math.min(PREVIEW_HEIGHT, screen.y + screen.h - frame.y - PREVIEW_GAP);
			preview.show(clip, new HSRect(x, frame.y, width, height));
		}

		function createChooser(): HSChooser {
			const created = hs.chooser.create();
			created.visibleRows = 9;
			created.setChoices(buildRows);
			created.onQueryChange = (query) => {
				if (mode === "all") files.search(query.startsWith(":") ? "" : query);
			};
			created.onSelect = choose;
			created.onSelectionChange = (_row, item) => updatePreview(item);
			created.onContextMenuSelect = chooseFromMenu;
			created.onHide = () => {
				preview.hide();
				files.clear();
			};
			return created;
		}

		function toggle(next: Mode) {
			chooser ??= createChooser();
			const wasVisible = chooser.isVisible;
			if (wasVisible) chooser.hide();
			if (wasVisible && mode === next) return;

			mode = next;
			clipboard.check();
			apps.refresh();
			chooser.query = "";
			chooser.placeholder = PLACEHOLDERS[mode];
			chooser.contextMenu = [
				{ title: "Copy", action: "copy" },
				...(mode === "emoji" ? [] : [{ title: "Show in Finder", action: "reveal" }]),
				...(mode === "clipboard" ? [{ type: "divider" } as const, { title: "Delete from History", action: "delete" }] : []),
			];

			const screen = (hs.screen.main() ?? hs.screen.all()[0]).frame;
			// Clipboard history always has a preview, so centre the two together.
			const total = mode === "clipboard" ? CHOOSER_WIDTH + PREVIEW_GAP + PREVIEW_WIDTH : CHOOSER_WIDTH;
			const x = screen.x + Math.max(PREVIEW_GAP, (screen.w - total) / 2);
			chooser.frame = new HSRect(Math.round(x), Math.round(screen.y + screen.h * 0.18), CHOOSER_WIDTH, 0);
			chooser.show();
		}

		return {
			start() {
				clipboard.start();
				loadThumbnails();
				// Reads the emoji and draws the first ones, so that they open at once.
				warmUpTimer = hs.timer.doAfter(EMOJI_WARM_UP_SECONDS, () => void emojiRows(""));
				if (!files.available) context.log("fd is not installed, so files can't be searched");
			},
			stop() {
				chooser?.hide();
				chooser = null;
				files.clear();
				clipboard.stop();
				thumbnails.stop();
				preview.destroy();
				warmUpTimer?.stop();
				emojiCanvas?.destroy();
				emojiCanvas = null;
			},
			menu: () => [
				{ title: "Open Launcher", fn: () => toggle("all") },
				{ title: "Clipboard History", fn: () => toggle("clipboard") },
				{ title: "Emoji", fn: () => toggle("emoji") },
				{ title: "-" },
				{
					title: "Clear Clipboard History…",
					disabled: clipboard.all().length === 0,
					fn: () =>
						hs.ui
							.dialog("Clear clipboard history?")
							.informativeText(`This deletes ${clipboard.all().length} saved clips. What is on the clipboard now stays.`)
							.style("warning")
							.buttons(["Clear", "Cancel"])
							.onButton((button) => {
								if (button === 0) clipboard.clear();
							})
							.show(),
				},
				{
					title: "Reset App Ranking",
					fn: () => {
						apps.resetUsage();
						hud.success("App ranking reset");
					},
				},
			],
			actions: {
				open: () => toggle("all"),
				clipboard: () => toggle("clipboard"),
				emoji: () => toggle("emoji"),
			},
		};
	},
} satisfies ModuleDefinition;
