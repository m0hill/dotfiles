// Lists the modules, in menu order.

import { create } from "./lib/controller.ts";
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

declare global {
	/** The controller, for `hs2` */
	var automations: ReturnType<typeof create>;
}

globalThis.automations = create([
	launcher,
	tiling,
	inputSwitch,
	spotifyVolume,
	screenshotCopy,
	ports,
	scripts,
	nothingEar,
	dictation,
	lyrics,
]);
automations.start();
hs.onShutdown = () => automations.stop();
