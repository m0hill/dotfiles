// Notifications, for results that arrive after the user has moved on. Immediate feedback goes in the HUD.

let requested = false;

/** @param options `seconds` removes it from Notification Center after that long */
export async function notify(title: string, body: string, { seconds }: { seconds?: number } = {}) {
	if (!requested) {
		requested = true;
		await hs.permissions.requestNotifications();
	}
	const notification = hs.notify.create({ title, body, sound: false })?.send();
	if (seconds !== undefined) hs.timer.doAfter(seconds, () => notification?.withdraw());
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function notifyError(title: string, error: unknown) {
	const message = messageOf(error);
	console.error(`${title}: ${message}`);
	return notify(title, message);
}
