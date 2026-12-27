// Lists local TCP listeners, scanned each time the menu opens.

import type { ModuleDefinition } from "../../types.ts"
import { isBoolean, isNumber, isShape, isString } from "../../lib/check.ts"
import { hud } from "../../lib/hud.ts"
import { notifyError } from "../../lib/notify.ts"
import { parseListeners, type Listener } from "./lsof.ts"

/** What `runAsync` throws when a program ran but failed */
const isExitError = isShape({ exitCode: isNumber, stderr: isString })

const urlOf = (listener: Listener) => `http://${listener.host}:${listener.port}`

function copy(label: string, text: string) {
  if (hs.pasteboard.writeString(text)) hud.success(`${label} copied`)
}

async function stop(listener: Listener) {
  try {
    await hs.task.runAsync("/bin/kill", ["-TERM", listener.pid], { timeout: 5 })
    hud.success(`Asked ${listener.process} to quit`, `Port ${listener.port}`)
  } catch (error) {
    const stderr = isExitError(error) ? error.stderr.trim() : ""
    notifyError(`Could not stop ${listener.process}`, stderr || error)
  }
}

function confirmStop(listener: Listener) {
  hs.ui
    .dialog(`Stop ${listener.process}?`)
    .informativeText(`It is listening on port ${listener.port} (PID ${listener.pid}). It will be asked to quit with SIGTERM.`)
    .style("warning")
    .buttons(["Stop", "Cancel"])
    .onButton((button) => {
      if (button === 0) void stop(listener)
    })
    .show()
}

export default {
  id: "ports",
  name: "Ports",
  symbol: "network",
  description: "Local TCP listeners and the processes behind them",
  enabledByDefault: true,
  start(context) {
    let listeners: Listener[] = []
    let failure: string | null = null

    const allInterfaces = context.setting("showAllInterfaces", false, isBoolean)

    async function scan() {
      const args = ["-nP", "-iTCP", "-sTCP:LISTEN", "+c0", "-F", "pcn"]
      try {
        const { stdout } = await hs.task.runAsync("/usr/sbin/lsof", args, {
          timeout: 5,
        })
        listeners = parseListeners(stdout, { allInterfaces: allInterfaces.value })
        failure = null
      } catch (error) {
        // lsof also exits 1 when nothing is listening.
        const foundNothing = isExitError(error) && error.exitCode === 1 && error.stderr === ""
        listeners = []
        failure = foundNothing ? null : String(error)
      }
    }

    const listenerMenu = (listener: Listener): HSMenuItem => ({
      title: `${listener.port}   ${listener.process}`,
      tooltip: listener.addresses.join(", "),
      menu: [
        {
          title: `PID ${listener.pid} on ${listener.addresses.join(", ")}`,
          disabled: true,
        },
        {
          title: `Open ${urlOf(listener)}`,
          fn: () => hs.urlevent.openURL(urlOf(listener)),
        },
        { title: "-" },
        { title: "Copy URL", fn: () => copy("URL", urlOf(listener)) },
        { title: "Copy Port", fn: () => copy("Port", String(listener.port)) },
        {
          title: "Copy Details",
          fn: () =>
            copy(
              "Details",
              [
                `Port: ${listener.port}`,
                `URL: ${urlOf(listener)}`,
                `Process: ${listener.process}`,
                `PID: ${listener.pid}`,
                `Address: ${listener.addresses.join(", ")}`,
              ].join("\n"),
            ),
        },
        { title: "-" },
        {
          title: "Stop Process…",
          color: "#FF453A",
          fn: () => confirmStop(listener),
        },
      ],
    })

    return {
      prepareMenu: scan,
      status: () => (failure ? "scan failed" : `${listeners.length} open`),
      menu: () => [
        ...(failure ? [{ title: failure, disabled: true }] : []),
        ...(listeners.length === 0 && !failure ? [{ title: "Nothing is listening", disabled: true }] : []),
        ...listeners.map(listenerMenu),
        { title: "-" },
        {
          title: "Copy List",
          disabled: listeners.length === 0,
          fn: () => copy("List", listeners.map(({ port, process, pid }) => `:${port}\t${process}\tpid ${pid}`).join("\n")),
        },
        {
          title: "Show All Interfaces",
          checked: allInterfaces.value,
          fn: () => {
            allInterfaces.value = !allInterfaces.value
          },
        },
      ],
    }
  },
} satisfies ModuleDefinition
