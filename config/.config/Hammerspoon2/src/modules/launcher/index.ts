// Finds apps, files and clipboard history from one search field.

import type { ModuleDefinition } from "../../types.ts";
import { abbreviate } from "../../lib/files.ts";
import { hud } from "../../lib/hud.ts";
import { notifyError } from "../../lib/notify.ts";
import { createApps } from "./apps.ts";
import { createClipboard, imagePath, type Clip } from "./clipboard.ts";
import { createFileSearch } from "./filesearch.ts";
import { createPreview } from "./preview.ts";
import { rank } from "./rank.ts";
import { createThumbnails } from "./thumbnails.ts";

export type Mode = "all" | "clipboard";
export type Row = HSChooserChoice & {
	kind: "app" | "file" | "clip" | "empty";
	id: string;
};

const MAX_APPS = 12;
const MAX_CLIPS = 30;
const MAX_FILES = 20;
const CHOOSER_WIDTH = 640;
const PREVIEW_WIDTH = 440;
const PREVIEW_HEIGHT = 525;
const PREVIEW_GAP = 10;
const MAX_ROW_TEXT = 120;
// The app underneath has to get keyboard focus back before it can take ⌘V.
const PASTE_DELAY_SECONDS = 0.08;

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
	description: "Finds apps, files and clipboard history",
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

		function buildRows(query: string) {
			const clips = clipboard.all().map((clip) => ({
				title: `${clip.text} ${clip.source ?? ""}`,
				hidden: clip.imageText,
				clip,
			}));
			if (mode === "clipboard") {
				rows = rank(query, clips, clips.length).map(({ item }) => clipRow(item.clip));
				if (rows.length === 0) {
					const text = query.trim() ? "No matching clips" : "Clipboard history is empty";
					rows = [
						{
							kind: "empty",
							id: "empty",
							text,
							valid: false,
							contextMenu: false,
						},
					];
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

		/** Return opens or pastes. With Option, it shows the file in Finder, or copies without pasting. */
		function choose(row: HSChooserChoice | null) {
			if (!row) return;
			const alternate = hs.eventtap.currentModifiers().includes("alt");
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
			const path = row.kind === "clip" ? clip && (imagePath(clip) ?? clip.paths?.[0]) : row.id;
			if (item.action === "delete") {
				if (clip) clipboard.remove(clip);
				return;
			}
			chooser?.hide();
			if (item.action === "reveal") {
				if (path) revealPath(path);
				else hud.warn("Text has no file to show");
			} else if (clip ? copyClip(clip) : hs.pasteboard.writeString(row.id)) {
				hud.success(clip ? "Copied" : "Path copied");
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
				if (mode === "all") files.search(query);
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
			chooser.placeholder = mode === "all" ? "Search apps, files and clipboard" : "Search clipboard history";
			chooser.contextMenu =
				mode === "all"
					? [
							{ title: "Copy", action: "copy" },
							{ title: "Show in Finder", action: "reveal" },
						]
					: [
							{ title: "Copy", action: "copy" },
							{ title: "Show in Finder", action: "reveal" },
							{ type: "divider" },
							{ title: "Delete from History", action: "delete" },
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
				if (!files.available) context.log("fd is not installed, so files can't be searched");
			},
			stop() {
				chooser?.hide();
				chooser = null;
				files.clear();
				clipboard.stop();
				thumbnails.stop();
				preview.destroy();
			},
			menu: () => [
				{ title: "Open Launcher", fn: () => toggle("all") },
				{ title: "Clipboard History", fn: () => toggle("clipboard") },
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
			},
		};
	},
} satisfies ModuleDefinition;
