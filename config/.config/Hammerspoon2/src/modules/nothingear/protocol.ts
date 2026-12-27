// Nothing's earbud protocol: small framed commands over one BLE service. Kept free of `hs` so it can be
// tested with Node.
//
// Frame: 55 60 01, command (2), payload length (2), sequence, payload, CRC-16 (2). Numbers are little-endian.
// A reply has the command's top bit cleared.

export const COMMANDS = {
	battery: 0xc007,
	noiseQuery: 0xc01e,
	noiseSet: 0xf00f,
	equaliserQuery: 0xc01f,
	equaliserSet: 0xf010,
	bassQuery: 0xc04e,
	bassSet: 0xf051,
};
const HEADER = [0x55, 0x60, 0x01];
const HEADER_LENGTH = 8;

export const NOISE_MODES = [
	{ value: 1, title: "Noise Cancelling, Strong" },
	{ value: 2, title: "Noise Cancelling, Medium" },
	{ value: 3, title: "Noise Cancelling, Weak" },
	{ value: 4, title: "Noise Cancelling, Smart" },
	{ value: 8, title: "Noise Cancelling, Smart 2" },
	{ value: 6, title: "Comfortable" },
	{ value: 7, title: "Transparency" },
	{ value: 5, title: "Off" },
];
export const EQUALISERS = [
	{ value: 0, title: "Balanced" },
	{ value: 1, title: "More Voice" },
	{ value: 2, title: "More Treble" },
	{ value: 3, title: "More Bass" },
	{ value: 4, title: "Dirac" },
	{ value: 5, title: "Custom" },
];
const BATTERY_NAMES: Record<number, string> = { 2: "Left", 3: "Right", 4: "Case" };

export type Battery = { name: string; level: number; charging: boolean };

export function crc16(bytes: ArrayLike<number>) {
	let crc = 0xffff;
	for (const byte of Array.from(bytes)) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
	}
	return crc;
}

const littleEndian = (value: number) => [value & 0xff, value >> 8];

export function encode(command: number, payload: number[] = []) {
	const body = [...HEADER, ...littleEndian(command), ...littleEndian(payload.length), 1, ...payload];
	return new Uint8Array([...body, ...littleEndian(crc16(body))]);
}

/** Replies aren't checked against their CRC, because some of the earbuds' frames don't carry one. */
export function decode(frame: Uint8Array): { command: number; payload: Uint8Array } | null {
	if (frame.length < HEADER_LENGTH || frame[0] !== HEADER[0]) return null;
	const length = frame[5] | (frame[6] << 8);
	if (frame.length < HEADER_LENGTH + length) return null;
	return {
		command: frame[3] | (frame[4] << 8),
		payload: frame.slice(HEADER_LENGTH, HEADER_LENGTH + length),
	};
}

export const replyTo = (command: number) => command & 0x7fff;

/** @param payload A count, then an ID and a level for each part */
export function parseBattery(payload: Uint8Array): Battery[] {
	const parts = [];
	for (let at = 1; at + 1 < payload.length && parts.length < payload[0]; at += 2) {
		const name = BATTERY_NAMES[payload[at]];
		if (name)
			parts.push({
				name,
				level: payload[at + 1] & 0x7f,
				charging: (payload[at + 1] & 0x80) !== 0,
			});
	}
	return parts;
}
