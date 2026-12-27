// Lists the modules, in menu order, and starts them.

import { buildMenu, showMenu } from "./app/menu.ts";
import { createModule } from "./app/module.ts";
import inputSwitch from "./modules/inputswitch.ts";
import launcher from "./modules/launcher/index.ts";
import lyrics from "./modules/lyrics/index.ts";
import nothingEar from "./modules/nothingear/index.ts";
import ports from "./modules/ports/index.ts";
import screenshotCopy from "./modules/screenshotcopy.ts";
import scripts from "./modules/scripts.ts";
import spotifyVolume from "./modules/spotifyvolume.ts";
import dictation from "./modules/stt/index.ts";
import tiling from "./modules/tiling.ts";

if (!hs.permissions.checkAccessibility()) hs.permissions.requestAccessibility();

const definitions = [launcher, tiling, inputSwitch, spotifyVolume, screenshotCopy, ports, scripts, nothingEar, dictation, lyrics];
const modules = definitions.map(createModule);
const removeMenu = showMenu(modules);

hs.onShutdown = () => {
	for (const module of modules) module.stop();
	removeMenu();
};

declare global {
	/** For looking at the modules from `hs2` */
	var automations: { modules: typeof modules; buildMenu(): HSMenuItem[] };
}
globalThis.automations = { modules, buildMenu: () => buildMenu(modules) };
