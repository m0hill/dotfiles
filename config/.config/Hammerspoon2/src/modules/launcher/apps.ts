// The installed applications, most used first.

import type { ModuleContext } from "../../types.ts"
import { basename, expand } from "../../lib/files.ts"
import { pathRow, type Icons, type Item } from "./item.ts"
import { createUsage } from "./usage.ts"

const FINDER = "/System/Library/CoreServices/Finder.app"
const APP_FOLDERS = ["/Applications", "~/Applications", "/System/Applications"]
const SCAN_DEPTH = 3
const ALIASES: Record<string, string[]> = {
  "System Settings": ["settings", "preferences", "system preferences", "prefs"],
}

type App = { title: string; path: string; aliases?: string[] }

function scan(folder: string, depth: number, apps: Map<string, App>) {
  for (const entry of hs.fs.list(folder) ?? []) {
    if (entry.startsWith(".")) continue
    const path = `${folder}/${entry}`
    if (entry.endsWith(".app")) addApp(path, apps)
    else if (depth < SCAN_DEPTH && hs.fs.isDirectory(path)) scan(path, depth + 1, apps)
  }
}

function addApp(path: string, apps: Map<string, App>) {
  const title = basename(path).replace(/\.app$/, "")
  apps.set(path, { title, path, aliases: ALIASES[title] })
}

export function createApps(context: ModuleContext, icons: Icons) {
  const usage = createUsage(context, "appUsage")
  let sorted: App[] = []

  return {
    /** Finds newly installed apps and puts the most used first. */
    refresh() {
      const apps: Map<string, App> = new Map()
      addApp(FINDER, apps)
      for (const folder of APP_FOLDERS) scan(expand(folder), 1, apps)
      const used = usage.counts()
      sorted = [...apps.values()].sort(
        (a, b) =>
          (used[b.path]?.count ?? 0) - (used[a.path]?.count ?? 0) ||
          (used[b.path]?.lastUsed ?? 0) - (used[a.path]?.lastUsed ?? 0) ||
          a.title.localeCompare(b.title),
      )
    },
    items: () =>
      sorted.map(({ title, path, aliases }): Item => {
        const row = () => {
          const opens = pathRow(title, path, icons)
          return {
            ...opens,
            choose() {
              usage.record(path)
              opens.choose()
            },
          }
        }
        return { title, aliases, row }
      }),
    resetUsage: usage.reset,
  }
}
