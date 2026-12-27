// Small jobs for macOS that several modules need.

import { notifyError } from "./notify.ts"

const open = (args: string[], failure: string) =>
  void hs.task.runAsync("/usr/bin/open", args).catch((error: unknown) => notifyError(failure, error))

export const openPath = (path: string) => open([path], "Could not open it")

export const showInFinder = (path: string) => open(["-R", path], "Could not show it")

/** @returns null when the preference isn't set */
export const readPreference = (domain: string, key: string): Promise<string | null> =>
  hs.task.runAsync("/usr/bin/defaults", ["read", domain, key], { timeout: 5 }).then(
    (result) => result.stdout.trim(),
    () => null,
  )

/** The part of the screen with the focused window that the menu bar and the Dock leave free. */
export const screenFrame = () => (hs.screen.main() ?? hs.screen.all()[0]).frame
