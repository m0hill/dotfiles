// The menu bar menu.

import type { Module } from "./module.ts"
import { messageOf } from "../lib/notify.ts"

const WAIT_SECONDS = 0.4
const SEPARATOR = { title: "-" }

const symbolImage = (name: string) => HSImage.fromSymbol(name) ?? undefined

/** What a module's own menu holds. It is empty while the module isn't running. */
function moduleItems({ running }: Module): HSMenuItem[] {
  const own = running?.menu?.() ?? []
  const shortcuts = running?.shortcuts.map((shortcut) => shortcut.menuItem()) ?? []
  return [
    ...own,
    ...(own.length > 0 && shortcuts.length > 0 ? [SEPARATOR] : []),
    ...(shortcuts.length > 0 ? [{ title: "Shortcuts", menu: shortcuts }] : []),
  ]
}

export function buildMenu(modules: Module[]): HSMenuItem[] {
  const grant = { title: "Grant Accessibility Access…", color: "#FF9F0A", fn: hs.permissions.requestAccessibility }
  return [
    ...(hs.permissions.checkAccessibility() ? [] : [grant, SEPARATOR]),
    ...modules.flatMap((module) => {
      const menu = moduleItems(module)
      if (menu.length === 0) return []
      const status = module.running?.status?.()
      const title = status ? `${module.name}  —  ${status}` : module.name
      return [{ title, icon: symbolImage(module.symbol), tooltip: module.description, menu }]
    }),
    SEPARATOR,
    {
      title: "Modules",
      icon: symbolImage("switch.2"),
      menu: modules.map((module) => ({
        title: module.name,
        tooltip: module.description,
        checked: module.enabled,
        fn: module.toggle,
      })),
    },
    SEPARATOR,
    { title: "Open Console", fn: hs.openConsole },
    { title: "Reload Config", shortcut: "⌘R", fn: hs.reload },
  ]
}

async function prepare({ name, running }: Module) {
  try {
    await running?.prepareMenu?.()
  } catch (error) {
    console.error(`${name} could not refresh its menu: ${messageOf(error)}`)
  }
}

/** @returns Removes it from the menu bar */
export function showMenu(modules: Module[]) {
  const item = hs.menubar.create(false, "automations")
  let opening = false

  /** Lets modules refresh what they show, without letting a slow one hold up the menu. */
  async function open() {
    if (opening) return
    opening = true
    await Promise.race([
      Promise.all(modules.map(prepare)),
      new Promise<void>((resolve) => {
        hs.timer.doAfter(WAIT_SECONDS, resolve)
      }),
    ])
    opening = false
    item.popUpMenu(buildMenu(modules))
  }

  item.setIcon(HSImage.fromSymbol("wand.and.rays"))
  item.setTooltip("Automations")
  item.setClickCallback(() => void open())
  return () => item.destroy()
}
