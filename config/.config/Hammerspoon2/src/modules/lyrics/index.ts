// Synced lyrics for the song playing in Spotify, in an overlay that can be dragged anywhere.

import * as v from "valibot"

import type { ModuleDefinition } from "../../types.ts"
import { screenFrame } from "../../lib/macos.ts"
import { messageOf } from "../../lib/notify.ts"
import { isSpotifyRunning, tellSpotify } from "../../lib/spotify.ts"
import { lineAt, parseLRC, type Line } from "./lrc.ts"

const FrameSchema = v.object({ x: v.number(), y: v.number(), w: v.number(), h: v.number() })
type Frame = v.InferOutput<typeof FrameSchema>

const LyricsSchema = v.object({ syncedLyrics: v.string() })

/** Name, artist, state and position, as TRACK_SCRIPT returns them */
const PlayingSchema = v.tuple([v.pipe(v.string(), v.nonEmpty()), v.string(), v.string(), v.number()])

type Track = {
  name: string
  artist: string
  playing: boolean
  position: number
  at: number
}

const SPOTIFY_EVENT = "com.spotify.client.PlaybackStateChanged"
const SIZE = { w: 600, h: 170 }
const [MIN_SCALE, MAX_SCALE, SCALE_STEP] = [0.6, 4, 0.1]
// Seeking and drift aren't announced, so check the position now and then.
const RESYNC_SECONDS = 10
const LINE_FADE_SECONDS = 0.25

const TRACK_SCRIPT = `
  if player state is stopped then return {"", "", "stopped", 0}
  return {name of current track, artist of current track, player state as string, player position}`

// Element positions in the canvas
const [INFO, CURRENT, NEXT] = [1, 2, 3]

export default {
  id: "lyrics",
  name: "Lyrics",
  symbol: "music.note.list",
  description: "Synced lyrics for the song playing in Spotify",
  enabledByDefault: false,
  start(context) {
    let canvas: HSCanvas | null = null
    let track: Track | null = null
    let song: string | null = null
    let lines: Line[] = []
    let message = ""
    let shownLine: string | null = null
    let endDrag = () => {}
    const lineTimer = context.timer()
    const resyncTimer = context.timer()
    const visible = context.setting("visible", true, v.boolean())
    const scale = context.setting("scale", 1, v.number())
    const savedFrame = context.setting<Frame | null>("frame", null, FrameSchema)

    function frame(): Frame {
      const saved = savedFrame.value
      const onScreen =
        saved &&
        hs.screen.all().some(({ frame: screen }) => {
          const [x, y] = [saved.x + saved.w / 2, saved.y + saved.h / 2]
          return x >= screen.x && x <= screen.x + screen.w && y >= screen.y && y <= screen.y + screen.h
        })
      if (saved && onScreen) return saved
      const screen = screenFrame()
      const [w, h] = [SIZE.w * scale.value, SIZE.h * scale.value]
      return {
        x: screen.x + (screen.w - w) / 2,
        y: screen.y + screen.h - h - 100,
        w,
        h,
      }
    }

    function createCanvas(): HSCanvas {
      const size = scale.value
      const text = {
        type: "text",
        text: "",
        textAlignment: "center",
        textLineBreak: "truncateTail",
      } as const
      const created = hs.canvas
        .create(frame())
        .level("floating")
        .behaviorList(["canJoinAllSpaces", "stationary", "fullScreenAuxiliary"])
        .clickActivating(false)
      created.appendElements([
        {
          type: "rectangle",
          action: "fill",
          roundedRectRadii: 22 * size,
          fillColor: { white: 0.07, alpha: 0.72 },
          trackMouseDown: true,
        },
        {
          ...text,
          textSize: 13 * size,
          textWeight: "medium",
          textColor: { white: 1, alpha: 0.5 },
          frame: { x: "5%", y: "10%", w: "90%", h: "16%" },
        },
        {
          ...text,
          textSize: 26 * size,
          textWeight: "bold",
          textColor: { white: 1 },
          textLineBreak: "wordWrap",
          frame: { x: "5%", y: "29%", w: "90%", h: "44%" },
        },
        {
          ...text,
          textSize: 17 * size,
          textWeight: "medium",
          textColor: { white: 1, alpha: 0.55 },
          frame: { x: "5%", y: "74%", w: "90%", h: "18%" },
        },
      ])
      created.mouseCallback((_canvas, name) => {
        if (name === "mouseDown") startDrag(created)
      })
      return created
    }

    function startDrag(target: HSCanvas) {
      const start = target.frame()
      const from = hs.eventtap.mouseLocation()
      endDrag()
      endDrag = context.watchEvents(
        ["leftMouseDragged", "leftMouseUp"],
        (event) => {
          const now = hs.eventtap.mouseLocation()
          const moved = {
            ...start,
            x: start.x + now.x - from.x,
            y: start.y + now.y - from.y,
          }
          target.setFrame(moved)
          if (event.name === "leftMouseUp") {
            savedFrame.value = moved
            hs.timer.doAfter(0, endDrag)
          }
          return undefined
        },
        { listenOnly: true },
      )
    }

    function render() {
      lineTimer.stop()
      if (!context.isActive()) return
      if (!track?.playing || !visible.value) {
        canvas?.hide(LINE_FADE_SECONDS)
        return
      }
      const target = (canvas ??= createCanvas())
      const position = track.position + (hs.timer.secondsSinceEpoch() - track.at)
      const index = lineAt(lines, position)
      const line = message || (index >= 0 ? lines[index].text || "♪" : "♪")
      const next = message ? undefined : lines[index + 1]

      target.setElementAttribute(INFO, "text", `${track.name} — ${track.artist}`)
      target.setElementAttribute(NEXT, "text", next?.text ?? "")
      target.setElementAttribute(CURRENT, "text", line)
      const key = `${song}:${index}:${message}`
      if (key !== shownLine) {
        shownLine = key
        target.setElementAttribute(CURRENT, "textColor", {
          white: 1,
          alpha: 0.25,
        })
        void hs.canvas.animate({ duration: LINE_FADE_SECONDS }, () => {
          target.setElementAttribute(CURRENT, "textColor", {
            white: 1,
            alpha: 1,
          })
        })
      }
      target.show()
      if (next) lineTimer.after(Math.max(0.05, next.time - position), render)
    }

    async function loadLyrics(current: Track) {
      const key = song
      lines = []
      message = "Finding lyrics…"
      render()
      const query = `track_name=${encodeURIComponent(current.name)}&artist_name=${encodeURIComponent(current.artist)}`
      const response = await hs.http.get(`https://lrclib.net/api/get?${query}`)
      if (song !== key) return
      if (response.status === 200) {
        const found: unknown = JSON.parse(response.body)
        lines = parseLRC(v.is(LyricsSchema, found) ? found.syncedLyrics : null)
        message = lines.length > 0 ? "" : "No synced lyrics for this song"
      } else {
        message = response.status === 404 ? "No lyrics for this song" : "Lyrics are unavailable"
        if (response.status !== 404) context.log(`lrclib.net answered ${response.status}`)
      }
      render()
    }

    function sync() {
      update().catch((error: unknown) => {
        context.log(`Could not sync with Spotify: ${messageOf(error)}`)
        resyncTimer.after(RESYNC_SECONDS, sync)
      })
    }

    async function update() {
      const answer = isSpotifyRunning() ? await tellSpotify(TRACK_SCRIPT) : null
      if (!context.isActive()) return
      // Not a track when nothing is playing
      if (v.is(PlayingSchema, answer)) {
        const [name, artist, state, position] = answer
        track = { name, artist, playing: state === "playing", position, at: hs.timer.secondsSinceEpoch() }
      } else {
        track = null
      }
      const next = track ? `${track.name}\n${track.artist}` : null
      if (track && next !== song) {
        song = next
        loadLyrics(track).catch((error: unknown) => {
          message = "Lyrics are unavailable"
          context.log(String(error))
          render()
        })
      } else {
        song = next
        render()
      }
      resyncTimer.stop()
      if (track?.playing) resyncTimer.after(RESYNC_SECONDS, sync)
    }

    function setScale(value: number) {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 10) / 10))
      const old = canvas?.frame() ?? frame()
      const [w, h] = [SIZE.w * next, SIZE.h * next]
      scale.value = next
      savedFrame.value = { x: old.x + (old.w - w) / 2, y: old.y + (old.h - h) / 2, w, h }
      canvas?.destroy()
      canvas = null
      render()
    }

    context.onEnd(() => canvas?.destroy())
    context.listen(hs.distributednotifications, SPOTIFY_EVENT, sync)
    sync()

    return {
      status: () => (track?.playing ? track.name : null),
      menu: () => [
        {
          title: "Show Overlay",
          checked: visible.value,
          fn: () => {
            visible.value = !visible.value
            render()
          },
        },
        { title: "-" },
        {
          title: `Larger`,
          disabled: scale.value >= MAX_SCALE,
          fn: () => setScale(scale.value + SCALE_STEP),
        },
        {
          title: `Smaller`,
          disabled: scale.value <= MIN_SCALE,
          fn: () => setScale(scale.value - SCALE_STEP),
        },
        {
          title: `Reset Size (now ${Math.round(scale.value * 100)}%)`,
          disabled: scale.value === 1,
          fn: () => setScale(1),
        },
        {
          title: "Reset Position",
          fn: () => {
            savedFrame.reset()
            canvas?.setFrame(frame())
          },
        },
      ],
    }
  },
} satisfies ModuleDefinition
