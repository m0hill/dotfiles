# Hammerspoon 2

Desktop automations in TypeScript, for [Hammerspoon 2](https://www.hammerspoon.org/2/) on macOS 27 or later. Everything is
controlled from the wand icon in the menu bar: turn modules on and off, change shortcuts, and use each module's own controls.

## Setup

1. `brew bundle` installs Hammerspoon 2, and mise installs Bun, which compiles the config. File search also needs `fd`, and dictation needs `sox`.
2. Stow the `config` package, then open Hammerspoon 2.
3. Grant Accessibility access. Modules that need it start as soon as it is granted.
4. macOS asks for Notifications, Bluetooth, Microphone and control of Spotify when they are first used.
5. In Keyboard settings, set "Press 🌐 key to" to Do Nothing, or macOS handles Globe taps too.

## Modules

| Module | What it does | Default shortcut |
| --- | --- | --- |
| Launcher | Finds apps, files and clipboard history. Return opens or pastes; ⌥↩ shows in Finder, or copies only | ⌘Space |
| Clipboard history | Part of Launcher. Keeps 200 clips with a preview; images are searchable by the text in them | ⇧⌘V |
| Emoji | Part of Launcher. Finds emoji by meaning, such as “deploy” or “lol”, and types the one you pick. Also opens with `:` in the launcher. ⌥↩ copies | ⌃⌘Space |
| Tiling | Halves or full on the big screen; windows on the laptop are always full | ⌃⌥ with ↩ ← → ↑ ↓ |
| Input Switch | Switches between English and Japanese | Tap 🌐 |
| Spotify Volume | Changes Spotify's own volume | ⌥ with a volume key |
| Screenshot Copy | Copies new screenshots as an image, a file and a path | |
| Ports | Lists local TCP listeners; open, copy or stop them | |
| Run Script | Runs scripts from the menu, one at a time | |
| Nothing Ear | Noise control, equaliser, bass boost and battery of Nothing Ear earbuds | |
| Dictation | Records, transcribes locally and pastes. Off by default. See [its README](src/modules/stt/README.md) | Tap right ⌥, or ⌥/ |
| Lyrics | Synced lyrics for the song playing in Spotify. Off by default | |

Clipboard history leaves out password managers and anything an app marks as private.

## Where things are

- `init.js` is what Hammerspoon loads. It compiles `src/` into `build/main.js` with Bun, then runs that.
- `src/main.ts` lists the modules, in menu order.
- `src/modules/launcher/emoji.ts` has a list for adding your own search words. `node tools/update-emoji.ts` rebuilds the emoji data, which comes from
  [emojibase](https://emojibase.dev) and [emojilib](https://github.com/muan/emojilib) (MIT).
- `src/lib/` holds what they share: the controller, the HUD, notifications, shortcuts and files.
- `~/.local/state/hammerspoon2/` holds settings and clipboard history. It is private, and outside this repository on purpose.

## Development

Edit a file and reload; there is no separate compile step. If the source has a syntax error, the last version that compiled keeps
running and an alert says so. Bun doesn't check types, so run the checks too:

```sh
node --test 'tests/*.test.ts'
bunx -p typescript tsc -p tsconfig.json
bunx prettier --check .
echo 'hs.reload()' | hs2
```
