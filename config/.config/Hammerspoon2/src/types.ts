// What a module is made of. See AGENTS.md for how the parts are used.

export type Hotkey = { mods: string[]; key: string };

export type HotkeySpec = {
	/** Stable name the binding is saved under */
	action: string;
	title: string;
	default: Hotkey;
};

export type Module = {
	/** Called when the module is enabled */
	start(): void;
	/** Must release everything start() created */
	stop(): void;
	/** Short state shown beside the module's name in the menu */
	status?(): string | null;
	/** The module's own menu items */
	menu?(): HSMenuItem[];
	/** Refreshes data the menu shows. The menu waits for it, briefly, before opening */
	prepareMenu?(): Promise<void>;
	/** Leaves a hotkey unbound when it returns false. Call context.rebindHotkeys() when the answer changes */
	usesHotkey?(action: string): boolean;
	/** One function for each entry in the definition's `hotkeys` */
	actions?: Record<string, () => void>;
};

export type ModuleDefinition = {
	id: string;
	name: string;
	/** SF Symbol shown in the menu */
	symbol: string;
	description: string;
	enabledByDefault: boolean;
	/** Waits for Accessibility access before starting */
	needsAccessibility?: boolean;
	hotkeys?: HotkeySpec[];
	create(context: ModuleContext): Module;
};

export type ModuleContext = {
	/** Reads a setting saved by set(), or `fallback` when there is none */
	get<T>(key: string, fallback: T): T;
	/** Saves a setting. `undefined` removes it */
	set(key: string, value: unknown): void;
	rebindHotkeys(): void;
	log(message: string): void;
};
