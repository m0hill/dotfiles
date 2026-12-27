// Noise control, equaliser, bass boost and battery of Nothing Ear earbuds.

import type { ModuleDefinition } from "../../types.ts";
import { hud } from "../../lib/hud.ts";
import { createEarbuds } from "./earbuds.ts";
import { COMMANDS, EQUALISERS, NOISE_MODES, parseBattery, type Battery } from "./protocol.ts";

export type State = {
	battery: Battery[];
	noise: number;
	equaliser: number;
	bass: { on: boolean; level: number };
};

// The earbuds connect audio first and answer BLE commands a little later.
const CONNECT_SETTLE_SECONDS = 3;
const BASS_LEVELS = [5, 10];

const isEarbuds = (device: any) => /nothing/i.test(device?.name ?? "");

const connectedEarbuds = () => hs.bluetooth.connectedDevices().find(isEarbuds);

const batteryText = ({ name, level, charging }: Battery) => `${name} ${level}%${charging ? " ⚡" : ""}`;

export default {
	id: "nothingear",
	name: "Nothing Ear",
	symbol: "earbuds",
	description: "Noise control, equaliser, bass boost and battery of Nothing Ear earbuds",
	enabledByDefault: true,
	create(context) {
		const earbuds = createEarbuds(context);
		let state: State | null = null;
		let connected = false;
		let busy = false;
		let failure: string | null = null;
		let settleTimer: HSTimer | null = null;

		async function refresh() {
			if (busy) return;
			busy = true;
			try {
				state = await earbuds.run(async (request) => {
					const battery = parseBattery(await request(COMMANDS.battery));
					const noise = (await request(COMMANDS.noiseQuery, [3]))[1];
					const equaliser = (await request(COMMANDS.equaliserQuery))[0];
					const [on, level] = await request(COMMANDS.bassQuery);
					return { battery, noise, equaliser, bass: { on: on === 1, level } };
				});
				failure = null;
			} catch (error) {
				failure = error instanceof Error ? error.message : String(error);
				context.log(failure);
			}
			busy = false;
		}

		async function apply(label: string, symbol: string, command: number, payload: number[], change: Partial<State>) {
			hud.show({
				title: label,
				subtitle: "Nothing Ear",
				symbol,
				color: "#5E5CE6",
				pulse: true,
				seconds: null,
			});
			try {
				const [result] = await earbuds.run((request) => request(command, payload));
				if (result !== 0) throw new Error("The earbuds refused the change");
				if (state) state = { ...state, ...change };
				hud.show({
					title: label,
					subtitle: "Nothing Ear",
					symbol,
					color: "#5E5CE6",
				});
			} catch (error) {
				hud.warn("Nothing Ear didn’t change", error instanceof Error ? error.message : String(error));
			}
		}

		function deviceConnected(device: any) {
			if (!isEarbuds(device)) return;
			connected = true;
			settleTimer?.stop();
			settleTimer = hs.timer.doAfter(CONNECT_SETTLE_SECONDS, async () => {
				await refresh();
				if (!connected || !state) return;
				hud.show({
					title: device.name,
					subtitle: state.battery.map(batteryText).join("   "),
					symbol: "earbuds",
					color: "#30D158",
					seconds: 2.5,
				});
			});
		}

		function deviceDisconnected(device: any) {
			if (!isEarbuds(device)) return;
			settleTimer?.stop();
			connected = false;
			state = null;
			failure = null;
		}

		return {
			start() {
				hs.bluetooth.on("connected", deviceConnected);
				hs.bluetooth.on("disconnected", deviceDisconnected);
				connected = connectedEarbuds() !== undefined;
				if (connected) refresh();
			},
			stop() {
				hs.bluetooth.off("connected", deviceConnected);
				hs.bluetooth.off("disconnected", deviceDisconnected);
				settleTimer?.stop();
			},
			status() {
				if (!connected) return "not connected";
				if (busy) return "checking";
				const levels = (state?.battery ?? []).filter(({ name }) => name !== "Case").map(({ level }) => level);
				return levels.length > 0 ? `${Math.min(...levels)}%` : failure ? "no answer" : null;
			},
			menu() {
				if (!connected) return [{ title: "Connect the earbuds to control them", disabled: true }];
				const current = state;
				return [
					...(failure ? [{ title: failure, color: "#FF9F0A", disabled: true }] : []),
					...(current
						? [
								{
									title: current.battery.map(batteryText).join("   "),
									disabled: true,
								},
								{ title: "-" },
							]
						: []),
					{
						title: "Noise Control",
						menu: NOISE_MODES.map(({ value, title }) => ({
							title,
							checked: current?.noise === value,
							fn: () =>
								void apply(title, "ear", COMMANDS.noiseSet, [1, value, 0], {
									noise: value,
								}),
						})),
					},
					{
						title: "Equaliser",
						menu: EQUALISERS.map(({ value, title }) => ({
							title,
							checked: current?.equaliser === value,
							fn: () => void apply(title, "slider.vertical.3", COMMANDS.equaliserSet, [value], { equaliser: value }),
						})),
					},
					{
						title: "Bass Boost",
						menu: [
							...BASS_LEVELS.map((level) => ({
								title: `Level ${level}`,
								checked: current?.bass.on === true && current.bass.level === level,
								fn: () =>
									void apply(`Bass Boost ${level}`, "waveform", COMMANDS.bassSet, [1, level], { bass: { on: true, level } }),
							})),
							{
								title: "Off",
								checked: current?.bass.on === false,
								fn: () => void apply("Bass Boost Off", "waveform", COMMANDS.bassSet, [0, 0], { bass: { on: false, level: 0 } }),
							},
						],
					},
					{ title: "-" },
					{ title: "Refresh", disabled: busy, fn: () => void refresh() },
				];
			},
		};
	},
} satisfies ModuleDefinition;
