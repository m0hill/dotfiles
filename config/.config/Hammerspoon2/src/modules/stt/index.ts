// Dictation: press once to record, again to transcribe locally and paste.

import type { ModuleDefinition } from "../../types.ts";
import { hud } from "../../lib/hud.ts";
import { notify, notifyError, play } from "../../lib/notify.ts";
import { runHelper, type HelperResult } from "./helper.ts";

export type Trigger = "right_option_only" | "combo";

export type Session = {
	path: string;
	phase: "recording" | "stopping" | "transcribing";
	recorder: HSTask;
	limit: HSTimer;
	helper: ReturnType<typeof runHelper>;
	helperFailure: string | null;
};

const REC_PATHS = ["/opt/homebrew/bin/rec", "/usr/local/bin/rec"];
const REC_ARGS = ["-q", "-c", "1", "-r", "16000", "-b", "32", "-e", "floating-point"];
const MAX_RECORDING_SECONDS = 300;
const MIN_BYTES = 2000;
const RECORDING = "#FF3B30";
const TRANSCRIBING = "#32ADE6";

export default {
	id: "stt",
	name: "Dictation",
	symbol: "waveform.badge.microphone",
	description: "Press once to record, again to transcribe locally and paste",
	enabledByDefault: false,
	needsAccessibility: true,
	hotkeys: [
		{
			action: "toggle",
			title: "Start or Stop Dictation",
			default: { mods: ["alt"], key: "/" },
		},
	],
	create(context) {
		const rec = REC_PATHS.find((path) => hs.fs.exists(path));
		let session: Session | null = null;
		let optionTap: HSEventTap | null = null;
		let escapeTap: HSEventTap | null = null;
		let helperStatus: HelperResult | null = null;
		let modelJob: { label: string; task: HSTask | null } | null = null;
		let optionDown = false;
		let optionUsed = false;
		let stopped = false;

		const trigger = (): Trigger => context.get("triggerMode", "right_option_only" as Trigger);
		const sound = (name: string) => {
			if (context.get("enableSound", true)) play(name);
		};

		async function checkHelper() {
			const result = await runHelper(["status"]).result;
			if (!modelJob) helperStatus = result;
		}

		/** Ends a session and removes everything it created. */
		function release(current: Session) {
			if (session === current) session = null;
			current.limit.stop();
			if (current.recorder.isRunning) current.recorder.terminate();
			if (current.helper.task?.isRunning) current.helper.task.terminate();
			if (escapeTap) hs.eventtap.removeWatcher(escapeTap);
			escapeTap = null;
			hs.fs.deletePath(current.path);
		}

		function fail(current: Session, message: string) {
			release(current);
			hud.warn("Dictation failed", message);
			context.log(message);
			sound("Basso");
		}

		function cancel() {
			if (!session) return;
			release(session);
			hud.show({ title: "Dictation cancelled", symbol: "mic.slash.fill" });
			sound("Funk");
		}

		function recorderStopped(current: Session) {
			if (session !== current) return;
			current.limit.stop();
			if (escapeTap) hs.eventtap.removeWatcher(escapeTap);
			escapeTap = null;
			const size = hs.fs.attributes(current.path)?.size ?? 0;
			if (current.helperFailure) return fail(current, current.helperFailure);
			if (size < MIN_BYTES) return fail(current, "The recording is too short");
			current.phase = "transcribing";
			hud.show({
				title: "Transcribing…",
				symbol: "waveform",
				color: TRANSCRIBING,
				pulse: true,
				seconds: null,
			});
			sound("Tink");
			current.helper.task?.sendInput("transcribe\n");
		}

		function helperFinished(current: Session, result: HelperResult) {
			if (session !== current) return;
			if (current.phase !== "transcribing") {
				// The model failed to load, which is reported once the recording stops.
				current.helperFailure = result.error ?? "The model could not be loaded";
				return;
			}
			if (!result.ok) return fail(current, result.error ?? "Transcription failed");
			const text = (result.text ?? "").trim();
			if (text === "") return fail(current, "No speech was heard");
			release(current);
			hs.pasteboard.writeString(text);
			hs.eventtap.keyStroke(["cmd"], "v");
			hud.success("Pasted", text);
			sound("Glass");
		}

		function begin() {
			if (modelJob) return hud.warn("Dictation is busy", modelJob.label);
			if (!rec) return hud.warn("sox is not installed", "brew install sox");
			if (!helperStatus?.modelAvailable) {
				checkHelper();
				return hud.warn("Dictation isn’t ready", helperStatus?.error ?? "Download the model from the menu");
			}
			const path = `${hs.fs.tempDirectory()}dictation-${Date.now()}.wav`;
			// Start recording before anything else, so the first word isn't lost.
			const recorder = hs.task.create(rec, [...REC_ARGS, path], () => recorderStopped(current)).start();
			// The model loads while you talk, then waits to be told that the file is complete.
			const helper = runHelper(["transcribe", "--input", path, "--wait"]);
			const limit = hs.timer.doAfter(MAX_RECORDING_SECONDS, finish);
			const current: Session = {
				path,
				phase: "recording",
				recorder,
				helper,
				limit,
				helperFailure: null,
			};
			session = current;
			helper.result.then((result) => helperFinished(current, result));

			escapeTap = hs.eventtap.addWatcher([hs.eventtap.eventTypes.keyDown], (event) => {
				if (event.keyCode !== hs.keycodes.map.escape) return hs.eventtap.emit;
				hs.timer.doAfter(0, cancel);
				return hs.eventtap.consume;
			});
			escapeTap?.start();
			hud.show({
				title: "Listening…",
				subtitle: "Esc to cancel",
				symbol: "mic.fill",
				color: RECORDING,
				pulse: true,
				seconds: null,
			});
			sound("Ping");
		}

		function finish() {
			if (session?.phase !== "recording") return;
			session.phase = "stopping";
			session.recorder.terminate(); // recorderStopped() carries on once the file is complete
		}

		function toggle() {
			if (session) finish();
			else begin();
		}

		/** A tap of Right Option alone. Any other key or modifier while it is down makes it a normal modifier. */
		function watchOption(event: HSEventTapEvent) {
			if (event.name === "keyDown") {
				optionUsed = true;
				return undefined;
			}
			const others = event.flags.some((flag) => !["alt", "rightAlt", "capslock"].includes(flag));
			const down = event.flags.includes("rightAlt");
			if (others) optionUsed = true;
			if (down === optionDown) return undefined;
			optionDown = down;
			if (down) optionUsed = others;
			else if (!optionUsed) hs.timer.doAfter(0, toggle);
			return undefined;
		}

		function watchTrigger() {
			if (optionTap) hs.eventtap.removeWatcher(optionTap);
			optionTap = null;
			if (trigger() !== "right_option_only") return;
			const { flagsChanged, keyDown } = hs.eventtap.eventTypes;
			optionTap = hs.eventtap.addWatcher([flagsChanged, keyDown], watchOption, true);
			if (!optionTap) throw new Error("Could not watch Right Option. Check Accessibility access.");
			optionTap.start();
		}

		async function changeModel(command: "download" | "delete") {
			if (modelJob || session) return;
			const downloading = command === "download";
			const { task, result } = runHelper([command]);
			modelJob = {
				label: downloading ? "Downloading the model" : "Deleting the model",
				task,
			};
			hud.show({
				title: `${modelJob.label}…`,
				symbol: downloading ? "arrow.down" : "trash.fill",
				color: TRANSCRIBING,
			});
			const outcome = await result;
			modelJob = null;
			if (stopped) return;
			helperStatus = outcome;
			if (!outcome.ok) notifyError("Dictation", outcome.error ?? "The model could not be changed");
			else notify("Dictation", downloading ? "The model is ready" : "The model was deleted", { seconds: 5 });
		}

		const triggerItem = (mode: Trigger, title: string) => ({
			title,
			checked: trigger() === mode,
			fn: () => {
				context.set("triggerMode", mode);
				watchTrigger();
				context.rebindHotkeys();
			},
		});

		return {
			start() {
				watchTrigger();
				checkHelper();
			},
			stop() {
				stopped = true;
				if (session) {
					release(session);
					hud.hide();
				}
				if (optionTap) hs.eventtap.removeWatcher(optionTap);
				optionTap = null;
				modelJob?.task?.terminate();
			},
			status() {
				if (session) return session.phase === "transcribing" ? "transcribing" : "recording";
				if (modelJob) return modelJob.label.toLowerCase();
				if (!helperStatus) return "checking";
				if (!helperStatus.modelAvailable) return helperStatus.error ?? "model missing";
				if (trigger() === "right_option_only" && hs.eventtap.isSecureInputEnabled()) return "blocked by a password field";
				return "ready";
			},
			menu: () => [
				{
					title: session ? "Stop and Transcribe" : "Start Dictation",
					fn: toggle,
				},
				{ title: "-" },
				triggerItem("right_option_only", "Trigger with Right Option"),
				triggerItem("combo", "Trigger with a Shortcut"),
				{
					title: "Play Sounds",
					checked: context.get("enableSound", true),
					fn: () => context.set("enableSound", !context.get("enableSound", true)),
				},
				{ title: "-" },
				helperStatus?.modelAvailable
					? {
							title: "Delete Model",
							disabled: modelJob !== null || session !== null,
							fn: () => void changeModel("delete"),
						}
					: {
							title: "Download Model (620 MB)",
							disabled: modelJob !== null,
							fn: () => void changeModel("download"),
						},
			],
			usesHotkey: () => trigger() === "combo",
			actions: { toggle },
		};
	},
} satisfies ModuleDefinition;
