// Nothing's earbud protocol: small framed commands over one BLE service. Kept free of `hs` so it can be
// tested outside Hammerspoon.
//
// Frame: 55 60 01, command (2), payload length (2), sequence, payload, CRC-16 (2). Numbers are little-endian.
// A reply has the command's top bit cleared.

const HEADER = [0x55, 0x60, 0x01]
const HEADER_LENGTH = 8

const BATTERY_NAMES: Record<number, string> = { 2: "Left", 3: "Right", 4: "Case" }

export type Battery = { name: string; level: number; charging: boolean }

function crc16(bytes: ArrayLike<number>) {
  let crc = 0xffff
  for (const byte of Array.from(bytes)) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1
  }
  return crc
}

const littleEndian = (value: number) => [value & 0xff, value >> 8]

export function encode(command: number, payload: number[] = []) {
  const body = [...HEADER, ...littleEndian(command), ...littleEndian(payload.length), 1, ...payload]
  return new Uint8Array([...body, ...littleEndian(crc16(body))])
}

/** Replies aren't checked against their CRC, because some of the earbuds' frames don't carry one. */
export function decode(frame: Uint8Array): { command: number; payload: Uint8Array } | null {
  if (frame.length < HEADER_LENGTH || frame[0] !== HEADER[0]) return null
  const length = frame[5] | (frame[6] << 8)
  if (frame.length < HEADER_LENGTH + length) return null
  return {
    command: frame[3] | (frame[4] << 8),
    payload: frame.slice(HEADER_LENGTH, HEADER_LENGTH + length),
  }
}

export const replyTo = (command: number) => command & 0x7fff

/** @param payload A count, then an ID and a level for each part */
export function parseBattery(payload: Uint8Array): Battery[] {
  const parts = []
  for (let at = 1; at + 1 < payload.length && parts.length < payload[0]; at += 2) {
    const name = BATTERY_NAMES[payload[at]]
    if (name)
      parts.push({
        name,
        level: payload[at + 1] & 0x7f,
        charging: (payload[at + 1] & 0x80) !== 0,
      })
  }
  return parts
}
