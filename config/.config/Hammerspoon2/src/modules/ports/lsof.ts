// Parses `lsof -F pcn` output. Kept free of `hs` so it can be tested outside Hammerspoon.

export type Listener = {
  pid: string
  process: string
  port: number
  addresses: string[]
  host: string
}

const isLocal = (address: string) => /^(\*|127\.0\.0\.1|localhost|\[::1\]|\[::\]):/.test(address)

function hostOf(address: string) {
  const host = address.replace(/:\d+$/, "")
  return ["*", "127.0.0.1", "localhost", "[::]"].includes(host) ? "localhost" : host
}

/** One entry for each process and port, sorted by port. */
export function parseListeners(output: string, { allInterfaces }: { allInterfaces: boolean }): Listener[] {
  const listeners: Map<string, Listener> = new Map()
  let pid = ""
  let process = "unknown"
  for (const line of output.split("\n")) {
    const value = line.slice(1)
    if (line[0] === "p") {
      pid = value
      process = "unknown"
    } else if (line[0] === "c") {
      process = value.replaceAll("\\x20", " ")
    } else if (line[0] === "n") {
      const port = Number(value.match(/:(\d+)$/)?.[1])
      if (!port || !(allInterfaces || isLocal(value))) continue
      const key = `${pid}:${port}`
      const known = listeners.get(key)
      if (!known)
        listeners.set(key, {
          pid,
          process,
          port,
          addresses: [value],
          host: hostOf(value),
        })
      else {
        if (!known.addresses.includes(value)) known.addresses.push(value)
        if (hostOf(value) === "localhost") known.host = "localhost"
      }
    }
  }
  return [...listeners.values()].sort((a, b) => a.port - b.port || a.process.localeCompare(b.process))
}
