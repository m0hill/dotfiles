// Finds apps, files, clipboard history and emoji from one search field.

import type { Keys, ModuleDefinition } from "../../types.ts"
import { hud } from "../../lib/hud.ts"
import { screenFrame, showInFinder } from "../../lib/macos.ts"
import { createApps } from "./apps.ts"
import { createClips } from "./clipboard/index.ts"
import { createPreview, PREVIEW_SPACE } from "./clipboard/preview.ts"
import { createEmoji } from "./emoji/index.ts"
import { createFiles } from "./files.ts"
import { createIcons, type Item, type Row } from "./item.ts"
import { rank } from "./rank.ts"

/** Shortcuts are saved under these names. */
const MODE_NAMES = ["all", "clipboard", "emoji"] as const
type Mode = (typeof MODE_NAMES)[number]

const COPY = { title: "Copy", action: "copy" }
const SHOW = { title: "Show in Finder", action: "show" }
const DELETE = { title: "Delete from History", action: "delete" }

const MODES: Record<
  Mode,
  {
    title: string
    placeholder: string
    keys: Keys
    /** Shown when nothing matches */
    nothing?: string
    /** Space to leave beside the launcher */
    beside: number
    rowMenu: HSChooserMenuItem[]
  }
> = {
  all: {
    title: "Open Launcher",
    placeholder: "Search apps, files and clipboard",
    keys: { mods: ["cmd"], key: "space" },
    beside: 0,
    rowMenu: [COPY, SHOW],
  },
  clipboard: {
    title: "Clipboard History",
    placeholder: "Search clipboard history",
    keys: { mods: ["cmd", "shift"], key: "v" },
    nothing: "No clips found",
    beside: PREVIEW_SPACE,
    rowMenu: [COPY, SHOW, { type: "divider" }, DELETE],
  },
  emoji: {
    title: "Emoji",
    placeholder: "Search emoji by name or meaning",
    keys: { mods: ["ctrl", "cmd"], key: "space" },
    nothing: "No matching emoji",
    beside: 0,
    rowMenu: [COPY],
  },
}

const EMOJI_PREFIX = ":"
const MAX_APPS = 12
const MAX_CLIPS = 30
/** Puts a clip above a file that matches about as well */
const CLIP_BONUS = 40
const WIDTH = 640
const MIN_MARGIN = 10

export default {
  id: "launcher",
  name: "Launcher",
  symbol: "magnifyingglass",
  description: "Finds apps, files, clipboard history and emoji",
  enabledByDefault: true,
  start(context) {
    const icons = createIcons()
    const apps = createApps(context, icons)
    const files = createFiles(context, icons, refreshRows)
    const clips = createClips(context, icons, refreshRows)
    const emoji = createEmoji(context, icons)
    const preview = createPreview(context)
    let chooser: HSChooser | null = null
    let openedMode: Mode = "all"
    let rows: Row[] = []

    /** Only for someone typing its name, so that scattered letters don't bring it up. */
    function emojiCommand(text: string): Row[] {
      const typed = text.trim().toLowerCase()
      const named = ["search emoji", "emoji", "emoticon", "smiley"].some((name) => name.startsWith(typed))
      if (typed.length < 2 || !named) return []
      const choose = () => void hs.timer.doAfter(0, () => toggle("emoji")) // once this one has closed
      return [
        {
          id: "command:emoji",
          text: "Search Emoji",
          subText: `Or type ${EMOJI_PREFIX} first`,
          image: icons("command:emoji", () => HSImage.fromSymbol("face.smiling")),
          choose,
          chooseAlternate: choose,
        },
      ]
    }

    /** What a query looks for, which a prefix can change. */
    function parse(query: string): { mode: Mode; text: string } {
      return openedMode === "all" && query.startsWith(EMOJI_PREFIX)
        ? { mode: "emoji", text: query.slice(EMOJI_PREFIX.length) }
        : { mode: openedMode, text: query }
    }

    const rowsOf = (matches: { item: Item }[]) => matches.map(({ item }) => item.row())

    const search: Record<Mode, (text: string) => Row[]> = {
      all(text) {
        const others = [
          ...rank(text, clips.items(), MAX_CLIPS).map(({ item, score }) => ({ item, score: score + CLIP_BONUS })),
          ...rank(text, files.items(), Infinity),
        ].sort((a, b) => b.score - a.score)
        // Apps always come first, so a file or clip that appears late can't steal Return.
        return [...rowsOf(rank(text, apps.items(), MAX_APPS)), ...emojiCommand(text), ...rowsOf(others)]
      },
      clipboard: (text) => rowsOf(rank(text, clips.items(), Infinity)),
      emoji: emoji.rows,
    }

    function choices(query: string): HSChooserChoice[] {
      const { mode, text } = parse(query)
      rows = search[mode](text)
      const { nothing } = MODES[mode]
      if (rows.length === 0 && nothing) return [{ text: nothing, valid: false, contextMenu: false }]
      return rows.map(({ id, text, subText, image, copy }) => ({ id, text, subText, image, contextMenu: copy !== undefined }))
    }

    const rowOf = (choice: HSChooserChoice | null) => rows.find(({ id }) => id === choice?.id)

    /** Rebuilds the rows after new results, keeping the selection on the row it was on. */
    function refreshRows() {
      if (!chooser?.isVisible) return
      const selected = rows[chooser.selectedRow]?.id
      chooser.refreshChoices()
      const row = rows.findIndex(({ id }) => id === selected)
      if (row > 0) chooser.selectedRow = row
    }

    function choose(choice: HSChooserChoice | null) {
      const row = rowOf(choice)
      if (hs.eventtap.currentModifiers().includes("alt")) row?.chooseAlternate()
      else row?.choose()
    }

    function chooseFromMenu(choice: HSChooserChoice, { action }: HSChooserMenuItem) {
      const row = rowOf(choice)
      if (!row) return
      if (action === DELETE.action) {
        row.remove?.()
        return
      }
      chooser?.hide()
      if (action === COPY.action) row.copy?.()
      else if (row.path) showInFinder(row.path)
      else hud.warn("It has no file to show")
    }

    function updatePreview(choice: HSChooserChoice | null) {
      const clip = rowOf(choice)?.preview
      const frame = chooser?.frame
      if (clip && frame) preview.show(clip, frame)
      else preview.hide()
    }

    function createChooser(): HSChooser {
      const created = hs.chooser.create()
      created.visibleRows = 9
      created.setChoices(choices)
      created.onQueryChange = (query) => {
        const { mode, text } = parse(query)
        files.search(mode === "all" ? text : "")
      }
      created.onSelect = choose
      created.onSelectionChange = (_row, choice) => updatePreview(choice)
      created.onContextMenuSelect = chooseFromMenu
      created.onHide = () => {
        preview.hide()
        files.clear()
      }
      return created
    }

    function toggle(mode: Mode) {
      chooser ??= createChooser()
      const wasVisible = chooser.isVisible
      if (wasVisible) chooser.hide()
      if (wasVisible && openedMode === mode) return

      openedMode = mode
      clips.check()
      apps.refresh()
      const { placeholder, rowMenu, beside } = MODES[mode]
      chooser.query = ""
      chooser.placeholder = placeholder
      chooser.contextMenu = rowMenu

      const screen = screenFrame()
      const x = screen.x + Math.max(MIN_MARGIN, (screen.w - WIDTH - beside) / 2)
      chooser.frame = new HSRect(Math.round(x), Math.round(screen.y + screen.h * 0.18), WIDTH, 0)
      chooser.show()
    }

    context.onEnd(() => chooser?.hide())
    for (const mode of MODE_NAMES) {
      context.shortcut({ id: mode, title: MODES[mode].title, default: MODES[mode].keys }, () => toggle(mode))
    }

    return {
      menu: () => [
        ...MODE_NAMES.map((mode) => ({ title: MODES[mode].title, fn: () => toggle(mode) })),
        { title: "-" },
        {
          title: "Clear Clipboard History…",
          disabled: clips.count() === 0,
          fn: () =>
            hs.ui
              .dialog("Clear clipboard history?")
              .informativeText(`This deletes ${clips.count()} saved clips. What is on the clipboard now stays.`)
              .style("warning")
              .buttons(["Clear", "Cancel"])
              .onButton((button) => {
                if (button === 0) clips.clear()
              })
              .show(),
        },
        {
          title: "Reset App Ranking",
          fn: () => {
            apps.resetUsage()
            hud.success("App ranking reset")
          },
        },
      ],
    }
  },
} satisfies ModuleDefinition
