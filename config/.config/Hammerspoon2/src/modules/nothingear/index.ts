// Noise control, equaliser, bass boost and battery of Nothing Ear earbuds.

import type { ModuleDefinition } from "../../types.ts"
import { hud } from "../../lib/hud.ts"
import { messageOf } from "../../lib/notify.ts"
import { BATTERY_QUERY, CONTROLS, type Control, type Option } from "./controls.ts"
import { createEarbuds, type BluetoothEventValue } from "./earbuds.ts"
import { parseBattery, type Battery } from "./protocol.ts"

type State = {
  battery: Battery[]
  values: Record<string, number>
}

// The earbuds connect audio first and answer BLE commands a little later.
const CONNECT_SETTLE_SECONDS = 3

const isEarbuds = ({ name }: { name: string | null }) => /nothing/i.test(name ?? "")

const batteryText = ({ name, level, charging }: Battery) => `${name} ${level}%${charging ? " ⚡" : ""}`

export default {
  id: "nothingear",
  name: "Nothing Ear",
  symbol: "earbuds",
  description: "Noise control, equaliser, bass boost and battery of Nothing Ear earbuds",
  enabledByDefault: true,
  start(context) {
    const earbuds = createEarbuds(context)
    const settleTimer = context.timer()
    let state: State | null = null
    let connected = hs.bluetooth.connectedDevices().some(isEarbuds)
    let busy = false
    let changing = false
    let failure: string | null = null

    async function refresh() {
      if (busy) return
      busy = true
      try {
        state = await earbuds.run(async (request) => {
          const battery = parseBattery(await request(BATTERY_QUERY))
          const values: State["values"] = {}
          for (const { id, query, read } of CONTROLS) values[id] = read(await request(query.command, query.payload))
          return { battery, values }
        })
        failure = null
      } catch (error) {
        failure = messageOf(error)
        context.log(failure)
      }
      busy = false
    }

    async function apply({ id, symbol, change }: Control, { value, title, label = title, payload }: Option) {
      const view = { title: label, subtitle: "Nothing Ear", symbol, color: "#5E5CE6" }
      changing = true
      hud.show({ ...view, pulse: true, seconds: null })
      try {
        const [result] = await earbuds.run((request) => request(change, payload))
        if (!context.isActive()) return
        if (result !== 0) throw new Error("The earbuds refused the change")
        if (state) state.values[id] = value
        hud.show(view)
      } catch (error) {
        if (context.isActive()) hud.warn("Nothing Ear didn’t change", messageOf(error))
      } finally {
        changing = false
      }
    }

    async function greet(name: string) {
      await refresh()
      if (!context.isActive() || !connected || !state) return
      hud.show({
        title: name,
        subtitle: state.battery.map(batteryText).join("   "),
        symbol: "earbuds",
        color: "#30D158",
        seconds: 2.5,
      })
    }

    context.onEnd(() => changing && hud.hide())
    context.listen(hs.bluetooth, "connected", (device: BluetoothEventValue) => {
      if (typeof device !== "object" || !isEarbuds(device)) return
      connected = true
      settleTimer.after(CONNECT_SETTLE_SECONDS, () => void greet(device.name ?? "Nothing Ear"))
    })
    context.listen(hs.bluetooth, "disconnected", (device: BluetoothEventValue) => {
      if (typeof device !== "object" || !isEarbuds(device)) return
      settleTimer.stop()
      connected = false
      state = null
      failure = null
    })
    if (connected) void refresh()

    const controlMenu = (control: Control): HSMenuItem => ({
      title: control.title,
      menu: control.options.map((option) => ({
        title: option.title,
        checked: state?.values[control.id] === option.value,
        fn: () => void apply(control, option),
      })),
    })

    return {
      status() {
        if (!connected) return "not connected"
        if (busy) return "checking"
        const levels = (state?.battery ?? []).filter(({ name }) => name !== "Case").map(({ level }) => level)
        return levels.length > 0 ? `${Math.min(...levels)}%` : failure ? "no answer" : null
      },
      menu() {
        if (!connected) return [{ title: "Connect the earbuds to control them", disabled: true }]
        return [
          ...(failure ? [{ title: failure, color: "#FF9F0A", disabled: true }] : []),
          ...(state ? [{ title: state.battery.map(batteryText).join("   "), disabled: true }, { title: "-" }] : []),
          ...CONTROLS.map(controlMenu),
          { title: "-" },
          { title: "Refresh", disabled: busy, fn: () => void refresh() },
        ]
      },
    }
  },
} satisfies ModuleDefinition
