// Talks to the earbuds over BLE. Hammerspoon connects for one batch of commands and then lets go, so the
// Nothing phone app can still connect.

import type { ModuleContext } from "../../types.ts"
import { isString } from "../../lib/check.ts"
import { messageOf } from "../../lib/notify.ts"
import { decode, encode, replyTo } from "./protocol.ts"

const SERVICE = "FD90"
const WRITE = "68745353-1810-4B13-83A2-C1B21B652C9B"
const NOTIFY = "CA235943-1810-45E6-8326-FC8CA3BC45CE"
const SCAN_SECONDS = 6
const REPLY_SECONDS = 4

/** Which of these it is depends on the event. */
export type BluetoothEventValue = HSBluetoothDevice | HSBluetoothPeripheral | boolean

type Request = (command: number, payload?: number[]) => Promise<Uint8Array>

function isEarbuds(peripheral: HSBluetoothPeripheral) {
  const { advertisement } = peripheral
  const name = peripheral.name ?? advertisement?.localName ?? ""
  const services = advertisement?.serviceUUIDs ?? []
  return /nothing/i.test(name) || services.some((uuid) => uuid.toUpperCase().includes(SERVICE))
}

async function scanForEarbuds(): Promise<HSBluetoothPeripheral | null> {
  let found: HSBluetoothPeripheral | null = null
  const discovered = (peripheral: BluetoothEventValue) => {
    if (found || typeof peripheral !== "object" || !("advertisement" in peripheral) || !isEarbuds(peripheral)) return
    found = peripheral
    hs.bluetooth.stopScan()
  }
  hs.bluetooth.on("discovered", discovered)
  try {
    await hs.bluetooth.scan({ seconds: SCAN_SECONDS })
  } finally {
    hs.bluetooth.off("discovered", discovered)
  }
  return found
}

export function createEarbuds(context: ModuleContext) {
  const lastPeripheral = context.setting("peripheral", "", isString)
  let queue: Promise<unknown> = Promise.resolve()

  async function open(peripheral: HSBluetoothPeripheral) {
    await peripheral.connect()
    lastPeripheral.value = peripheral.identifier
    return peripheral
  }

  async function connect() {
    // Looking up the last earbuds is much faster than scanning, but only works once Bluetooth is running here.
    const known = lastPeripheral.value ? hs.bluetooth.peripheral(lastPeripheral.value) : null
    if (known) {
      const opened = await open(known).catch(() => null)
      if (opened) return opened
    }
    const found = await scanForEarbuds()
    if (!found) throw new Error("The earbuds were not found nearby")
    return open(found)
  }

  async function session<T>(work: (request: Request) => Promise<T>) {
    const peripheral = await connect()
    const waiting: Map<number, (payload: Uint8Array) => void> = new Map()
    const received: (service?: string, characteristic?: string, value?: Uint8Array) => void = (
      _service,
      _characteristic,
      value,
    ) => {
      const frame = value && decode(value)
      if (frame) waiting.get(frame.command)?.(frame.payload)
    }
    const request: Request = (command, payload) =>
      new Promise((resolve, reject) => {
        const reply = replyTo(command)
        const timer = hs.timer.doAfter(REPLY_SECONDS, () => {
          waiting.delete(reply)
          reject(new Error("The earbuds did not answer"))
        })
        waiting.set(reply, (answer) => {
          timer.stop()
          waiting.delete(reply)
          resolve(answer)
        })
        peripheral.writeValue(SERVICE, WRITE, encode(command, payload)).catch((error: unknown) => {
          timer.stop()
          waiting.delete(reply)
          reject(new Error(messageOf(error), { cause: error }))
        })
      })

    peripheral.on("value", received)
    try {
      await peripheral.subscribe(SERVICE, NOTIFY)
      return await work(request)
    } finally {
      peripheral.off("value", received)
      peripheral.disconnect().catch((error: unknown) => context.log(`Could not disconnect: ${error}`))
    }
  }

  return {
    /** Runs commands on the earbuds, after any already under way. */
    run<T>(work: (request: Request) => Promise<T>): Promise<T> {
      const result = queue.then(() => session(work))
      queue = result.catch(() => {})
      return result
    },
  }
}
