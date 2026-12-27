// Starts and stops modules, keeps their settings, and builds the menu bar menu.

import type { Hotkey, HotkeySpec, Module, ModuleDefinition, ModuleContext } from "../types.ts";
import { STATE_DIR, ensurePrivateDir, readJSON, writeJSON } from "./files.ts";
import * as hotkeys from "./hotkeys.ts";
import { hud } from "./hud.ts";
import { notifyError } from "./notify.ts";

const MENU_WAIT_SECONDS = 0.4;
const ACCESS_CHECK_SECONDS = 2;

export function create(definitions: ModuleDefinition[]) {
	const settingsDir = `${STATE_DIR}/settings`;
	const configs: Map<
		string,
		{
			enabled: boolean;
			hotkeys: Record<string, Hotkey>;
			settings: Record<string, any>;
		}
	> = new Map();
	const running: Map<string, { module: Module; bound: HSHotkey[] }> = new Map();
	let menubar: HSMenuBarItem | null = null;
	let opening = false;
	let accessTimer: HSTimer | null = null;

	function config(definition: ModuleDefinition) {
		let value = configs.get(definition.id);
		if (!value) {
			const saved = readJSON(`${settingsDir}/${definition.id}.json`);
			value = {
				enabled: saved?.enabled ?? definition.enabledByDefault,
				hotkeys: saved?.hotkeys ?? {},
				settings: saved?.settings ?? {},
			};
			configs.set(definition.id, value);
		}
		return value;
	}

	const save = (definition: ModuleDefinition) => writeJSON(`${settingsDir}/${definition.id}.json`, config(definition));

	const contextFor = (definition: ModuleDefinition): ModuleContext => ({
		get: (key, fallback) => config(definition).settings[key] ?? fallback,
		set(key, value) {
			if (value === undefined) delete config(definition).settings[key];
			else config(definition).settings[key] = value;
			save(definition);
		},
		rebindHotkeys: () => bindHotkeys(definition),
		log: (message) => console.log(`[${definition.id}] ${message}`),
	});

	const hotkeyFor = (definition: ModuleDefinition, spec: HotkeySpec) => config(definition).hotkeys[spec.action] ?? spec.default;

	function startModule(definition: ModuleDefinition) {
		stopModule(definition);
		if (definition.needsAccessibility && !hs.permissions.checkAccessibility()) {
			waitForAccess();
			return;
		}
		try {
			const module = definition.create(contextFor(definition));
			running.set(definition.id, { module, bound: [] });
			module.start();
			bindHotkeys(definition);
		} catch (error) {
			stopModule(definition);
			notifyError(`${definition.name} could not start`, error);
		}
	}

	/** Starts the modules that need Accessibility access as soon as it is granted. */
	function waitForAccess() {
		accessTimer ??= hs.timer.doEvery(ACCESS_CHECK_SECONDS, () => {
			if (!hs.permissions.checkAccessibility()) return;
			accessTimer?.stop();
			accessTimer = null;
			for (const definition of definitions) {
				if (config(definition).enabled && !running.has(definition.id)) startModule(definition);
			}
		});
	}

	function bindHotkeys(definition: ModuleDefinition) {
		const instance = running.get(definition.id);
		if (!instance) return;
		for (const hotkey of instance.bound) hotkey.destroy();
		instance.bound = [];
		for (const spec of definition.hotkeys ?? []) {
			if (instance.module.usesHotkey?.(spec.action) === false) continue;
			const { mods, key } = hotkeyFor(definition, spec);
			const hotkey = hs.hotkey.bind(mods, key, instance.module.actions?.[spec.action] ?? null);
			if (hotkey) instance.bound.push(hotkey);
			else hud.warn(`${hotkeys.format({ mods, key })} is taken`, `${definition.name} · ${spec.title}`);
		}
	}

	function stopModule(definition: ModuleDefinition) {
		const instance = running.get(definition.id);
		if (!instance) return;
		running.delete(definition.id);
		for (const hotkey of instance.bound) hotkey.destroy();
		try {
			instance.module.stop();
		} catch (error) {
			notifyError(`${definition.name} did not stop cleanly`, error);
		}
	}

	function toggleModule(definition: ModuleDefinition) {
		const settings = config(definition);
		settings.enabled = !settings.enabled;
		save(definition);
		if (settings.enabled) startModule(definition);
		else stopModule(definition);
	}

	/** @param hotkey null goes back to the default */
	function setHotkey(definition: ModuleDefinition, spec: HotkeySpec, hotkey: Hotkey | null) {
		if (hotkey) config(definition).hotkeys[spec.action] = hotkey;
		else delete config(definition).hotkeys[spec.action];
		save(definition);
		bindHotkeys(definition);
	}

	function hotkeyMenu(definition: ModuleDefinition, spec: HotkeySpec): HSMenuItem {
		const custom = config(definition).hotkeys[spec.action] !== undefined;
		return {
			title: `${spec.title}   ${hotkeys.format(hotkeyFor(definition, spec))}`,
			menu: [
				{
					title: "Record New Shortcut…",
					fn: () =>
						hotkeys.record(spec.title, (hotkey: Hotkey | null) => {
							if (!hotkey) return;
							setHotkey(definition, spec, hotkey);
							hud.success(hotkeys.format(hotkey), spec.title);
						}),
				},
				{
					title: `Reset to ${hotkeys.format(spec.default)}`,
					disabled: !custom,
					fn: () => setHotkey(definition, spec, null),
				},
			],
		};
	}

	function runningMenu(definition: ModuleDefinition): HSMenuItem {
		const module = running.get(definition.id)?.module;
		const status = module?.status?.();
		const own = module?.menu?.() ?? [];
		const shortcuts = (definition.hotkeys ?? []).map((spec) => hotkeyMenu(definition, spec));
		return {
			title: status ? `${definition.name}  —  ${status}` : definition.name,
			icon: HSImage.fromSymbol(definition.symbol) ?? undefined,
			tooltip: definition.description,
			menu: [
				...own,
				...(own.length > 0 && shortcuts.length > 0 ? [{ title: "-" }] : []),
				...(shortcuts.length > 0 ? [{ title: "Shortcuts", menu: shortcuts }] : []),
			],
		};
	}

	function buildMenu(): HSMenuItem[] {
		const accessible = hs.permissions.checkAccessibility();
		return [
			...(accessible
				? []
				: [
						{
							title: "Grant Accessibility Access…",
							color: "#FF9F0A",
							fn: hs.permissions.requestAccessibility,
						},
						{ title: "-" },
					]),
			...definitions
				.filter((definition) => running.has(definition.id))
				.map(runningMenu)
				.filter((item) => (item.menu?.length ?? 0) > 0),
			{ title: "-" },
			{
				title: "Modules",
				icon: HSImage.fromSymbol("switch.2") ?? undefined,
				menu: definitions.map((definition) => ({
					title: definition.name,
					tooltip: definition.description,
					checked: config(definition).enabled,
					fn: () => toggleModule(definition),
				})),
			},
			{ title: "-" },
			{ title: "Open Console", fn: hs.openConsole },
			{ title: "Reload Config", shortcut: "⌘R", fn: hs.reload },
		];
	}

	/** Lets modules refresh what they show, without letting a slow one hold up the menu. */
	async function openMenu() {
		if (opening) return;
		opening = true;
		const refreshes = [...running.values()].map(({ module }) => module.prepareMenu?.());
		await Promise.race([
			Promise.allSettled(refreshes),
			new Promise((resolve) => hs.timer.doAfter(MENU_WAIT_SECONDS, () => resolve(undefined))),
		]);
		opening = false;
		menubar?.popUpMenu(buildMenu());
	}

	return {
		start() {
			ensurePrivateDir(STATE_DIR);
			ensurePrivateDir(settingsDir);
			if (!hs.permissions.checkAccessibility()) hs.permissions.requestAccessibility();

			menubar = hs.menubar.create(false, "automations");
			menubar.setIcon(HSImage.fromSymbol("wand.and.sparkles"));
			menubar.setTooltip("Automations");
			menubar.setClickCallback(openMenu);

			for (const definition of definitions) if (config(definition).enabled) startModule(definition);
		},
		stop() {
			hotkeys.cancelRecording();
			accessTimer?.stop();
			accessTimer = null;
			for (const definition of definitions) stopModule(definition);
			menubar?.destroy();
			menubar = null;
		},
		/** The running instance of a module, for poking at it from `hs2`. */
		module: (id: string) => running.get(id)?.module,
		buildMenu,
	};
}
