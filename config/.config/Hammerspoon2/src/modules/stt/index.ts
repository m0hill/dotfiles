// Dictation: press once to record, again to transcribe locally and paste.

import type { ModuleDefinition } from "../../types.ts";
import { hud } from "../../lib/hud.ts";
import { createLifetime, type Lifetime } from "../../lib/lifetime.ts";
import { onModifierTap } from "../../lib/modifiertap.ts";
import { notify, notifyError } from "../../lib/notify.ts";
import { runHelper, type HelperResult } from "./helper.ts";

type Trigger = "right_option_only" | "combo";

/** One dictation. Ending its lifetime stops the programs and removes the recording. */
type Session = {
	lifetime: Lifetime;
	path: string;
	phase: "recording" | "stopping" | "transcribing";
	/** Releases what is only needed while recording: Escape and the time limit */
	endRecording: () => void;
	recorder: HSTask;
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
	start(context) {
		const rec = REC_PATHS.find((path) => hs.fs.exists(path));
		let session: Session | null = null;
		let stopWatchingOption = () => {};
		let helperStatus: HelperResult | null = null;
		let modelJob: { label: string; task: HSTask | null } | null = null;
		const trigger = context.setting<Trigger>("triggerMode", "right_option_only");
		const soundEnabled = context.setting("enableSound", true);

		/** @param name A system sound, such as "Glass" */
		function play(name: string) {
			const sound = soundEnabled.value ? hs.sound.named(name) : null;
			if (!sound) return;
			sound.volume = 0.5;
			sound.play();
		}

		async function checkHelper() {
			const result = await runHelper(["status"]).result;
			if (!modelJob) helperStatus = result;
		}

		function release(current: Session) {
			if (session === current) session = null;
			current.lifetime.end();
		}

		function fail(current: Session, message: string) {
			release(current);
			hud.warn("Dictation failed", message);
			context.log(message);
			play("Basso");
		}

		function cancel() {
			if (!session) return;
			release(session);
			hud.show({ title: "Dictation cancelled", symbol: "mic.slash.fill" });
			play("Funk");
		}

		function recorderStopped(current: Session) {
			if (session !== current) return;
			current.endRecording();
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
			play("Tink");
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
			play("Glass");
		}

		function begin() {
			if (modelJob) return hud.warn("Dictation is busy", modelJob.label);
			if (!rec) return hud.warn("sox is not installed", "brew install sox");
			if (!helperStatus?.modelAvailable) {
				checkHelper();
				return hud.warn("Dictation isn’t ready", helperStatus?.error ?? "Download the model from the menu");
			}
			const lifetime = createLifetime();
			const recording = createLifetime();
			recording.watchEvents(["keyDown"], (event) => {
				if (event.keyCode !== hs.keycodes.map.escape) return hs.eventtap.emit;
				hs.timer.doAfter(0, cancel);
				return hs.eventtap.consume;
			});
			const path = `${hs.fs.tempDirectory()}dictation-${Date.now()}.wav`;
			lifetime.onEnd(() => hs.fs.deletePath(path));
			// Start recording before anything slow, so the first word isn't lost.
			const recorder = hs.task.create(rec, [...REC_ARGS, path], () => recorderStopped(current)).start();
			// The model loads while you talk, then waits to be told that the file is complete.
			const helper = runHelper(["transcribe", "--input", path, "--wait"]);
			for (const task of [recorder, helper.task]) lifetime.onEnd(() => task?.isRunning && task.terminate());

			const current: Session = {
				lifetime,
				path,
				phase: "recording",
				endRecording: lifetime.onEnd(recording.end),
				recorder,
				helper,
				helperFailure: null,
			};
			session = current;
			helper.result.then((result) => helperFinished(current, result));
			recording.timer().after(MAX_RECORDING_SECONDS, finish);
			hud.show({
				title: "Listening…",
				subtitle: "Esc to cancel",
				symbol: "mic.fill",
				color: RECORDING,
				pulse: true,
				seconds: null,
			});
			play("Ping");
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

		const byOption = () => trigger.value === "right_option_only";
		const shortcut = context.shortcut(
			{ id: "toggle", title: "Start or Stop Dictation", default: { mods: ["alt"], key: "/" }, enabled: !byOption() },
			toggle,
		);

		function applyTrigger() {
			stopWatchingOption();
			if (byOption()) stopWatchingOption = onModifierTap(context, "rightAlt", toggle);
			shortcut.enabled = !byOption();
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
			if (!context.isActive()) return;
			helperStatus = outcome;
			if (!outcome.ok) notifyError("Dictation", outcome.error ?? "The model could not be changed");
			else notify("Dictation", downloading ? "The model is ready" : "The model was deleted", { seconds: 5 });
		}

		const triggerItem = (mode: Trigger, title: string) => ({
			title,
			checked: trigger.value === mode,
			fn: () => {
				trigger.value = mode;
				applyTrigger();
			},
		});

		context.onEnd(() => {
			modelJob?.task?.terminate();
			if (!session) return;
			release(session);
			hud.hide();
		});
		applyTrigger();
		checkHelper();

		return {
			status() {
				if (session) return session.phase === "transcribing" ? "transcribing" : "recording";
				if (modelJob) return modelJob.label.toLowerCase();
				if (!helperStatus) return "checking";
				if (!helperStatus.modelAvailable) return helperStatus.error ?? "model missing";
				if (byOption() && hs.eventtap.isSecureInputEnabled()) return "blocked by a password field";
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
					checked: soundEnabled.value,
					fn: () => {
						soundEnabled.value = !soundEnabled.value;
					},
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
		};
	},
} satisfies ModuleDefinition;
