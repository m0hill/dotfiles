// Runs scripts from the menu, one at a time.

import type { ModuleDefinition } from "../types.ts"
import { isArrayOf, isShape, isString } from "../lib/check.ts"
import { HOME, abbreviate, basename, expand } from "../lib/files.ts"
import { hud } from "../lib/hud.ts"
import { showInFinder } from "../lib/macos.ts"
import { notify, notifyError } from "../lib/notify.ts"

// Hammerspoon starts with macOS's minimal PATH, so include the usual tool locations.
const PATH = [`${HOME}/.local/share/mise/shims`, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].join(":")

type Script = { name: string; path: string }

const isScript = isShape({ name: isString, path: isString })

const DEFAULT_SCRIPTS: Script[] = [{ name: "Paper", path: "~/projects/paper/paper.sh" }]

export default {
  id: "scripts",
  name: "Run Script",
  symbol: "terminal",
  description: "Runs scripts from the menu, one at a time",
  enabledByDefault: true,
  start(context) {
    let current: { script: Script; task: HSTask; cancelled: boolean } | null = null
    const lastResults: Map<string, string> = new Map()

    const scripts = context.setting("scripts", DEFAULT_SCRIPTS, isArrayOf(isScript))

    function run(script: Script) {
      if (current) return
      const path = expand(script.path)
      if (!hs.fs.exists(path)) {
        lastResults.set(script.path, "not found")
        notifyError(script.name, `${abbreviate(path)} does not exist`)
        return
      }
      let output = ""
      // Shell scripts need not be executable. Others run through their own shebang.
      const args = [`PATH=${PATH}`, ...(path.endsWith(".sh") ? ["/bin/bash"] : []), path]
      const task = hs.task.create(
        "/usr/bin/env",
        args,
        (exitCode, reason, launchError) => {
          if (current?.task !== task) return
          const { cancelled } = current
          current = null
          const lastLines = output.trim().split("\n").slice(-4).join("\n")
          if (cancelled) {
            lastResults.set(script.path, "cancelled")
            hud.warn("Script cancelled", script.name)
          } else if (exitCode === 0 && reason === "exit") {
            lastResults.set(script.path, "succeeded")
            notify(script.name, lastLines || "Finished", { seconds: 5 })
          } else {
            lastResults.set(script.path, `failed (${reason === "exit" ? `exit ${exitCode}` : reason})`)
            notifyError(`${script.name} failed`, launchError || lastLines || `Exit code ${exitCode}`)
          }
        },
        null,
        (_stream, data) => {
          output = (output + data).slice(-4000)
        },
      )
      current = { script, task, cancelled: false }
      lastResults.delete(script.path)
      task.start()
      hud.show({
        title: "Running",
        subtitle: script.name,
        symbol: "terminal",
        color: "#5E5CE6",
      })
    }

    function cancel() {
      if (!current) return
      current.cancelled = true
      current.task.terminateProcessGroup()
    }

    function add() {
      hs.ui
        .filePicker()
        .message("Choose a script to add")
        .defaultPath(HOME)
        .onSelection((path) => {
          if (typeof path !== "string") return
          if (scripts.value.some((script) => expand(script.path) === path)) {
            hud.warn("Already in the list", basename(path))
            return
          }
          hs.ui
            .textPrompt("Script name")
            .informativeText("Shown in the Run Script menu")
            .defaultText(basename(path))
            .buttons(["Add", "Cancel"])
            .onButton((button, text) => {
              const name = text.trim()
              if (button === 0 && name) scripts.value = [...scripts.value, { name, path: abbreviate(path) }]
            })
            .show()
        })
        .show()
    }

    function remove(script: Script) {
      hs.ui
        .dialog(`Remove ${script.name}?`)
        .informativeText("This removes it from the menu. The script file is kept.")
        .buttons(["Remove", "Cancel"])
        .onButton((button) => {
          if (button === 0) scripts.value = scripts.value.filter((other) => other.path !== script.path)
        })
        .show()
    }

    function scriptMenu(script: Script): HSMenuItem {
      const isCurrent = current?.script.path === script.path
      const result = isCurrent ? "running" : lastResults.get(script.path)
      return {
        title: result ? `${script.name}  —  ${result}` : script.name,
        menu: [
          isCurrent
            ? { title: "Cancel", fn: cancel }
            : {
                title: "Run",
                disabled: current !== null,
                fn: () => run(script),
              },
          {
            title: "Show in Finder",
            fn: () => showInFinder(expand(script.path)),
          },
          { title: "-" },
          { title: "Remove…", disabled: isCurrent, fn: () => remove(script) },
        ],
      }
    }

    context.onEnd(() => {
      const task = current?.task
      current = null
      task?.terminateProcessGroup()
    })

    return {
      status: () => (current ? `running ${current.script.name}` : null),
      menu: () => [
        ...scripts.value.map(scriptMenu),
        ...(scripts.value.length > 0 ? [{ title: "-" }] : []),
        { title: "Add Script…", fn: add },
      ],
    }
  },
} satisfies ModuleDefinition
