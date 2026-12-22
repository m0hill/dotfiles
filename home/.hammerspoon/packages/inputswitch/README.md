# Input Switch

Tap **Globe (fn)** to toggle between **English (ABC)** and **Japanese Katakana (カタカナ)**. A HUD appears at the bottom of the focused screen on every switch:

- blue **A · English** or red **カ · カタカナ** once the switch is sent
- orange **! · Didn't switch** if the input source is still unchanged after ~0.4s, including the reason when a password field (secure input) blocks Japanese

## Why not the native Globe key

macOS acts on the Globe tap only after the key comes back up, then routes it through the system input-source switcher. Japanese is an input *method* (Kotoeri), not a plain layout, and that generic path can update the menu bar while the focused app stays in roman input. It also only shows its small indicator in some text fields.

This module instead posts the JIS **英数** (keycode 102) / **かな** (keycode 104) keys, which Kotoeri handles inside the focused app. They work on US keyboards too and switch in about 10–40ms. かな always lands in Hiragana, so once Kotoeri is active the module selects its Katakana mode through `TISSelectInputSource`; changing modes inside an already-active input method is reliable. If the source has not reached the target after 250ms, it selects it directly through TIS, then reports failure.

From Hiragana (for example after Ctrl+Space), a Globe tap goes to English.

## Behavior

- Only a clean tap toggles: Globe pressed and released within 0.5s with no other key or modifier in between. Globe+arrows, Globe+F-keys, Globe+Delete, and so on keep working as normal.
- The Globe key event is never consumed.
- A watchdog restarts the event tap if macOS disables it after a timeout.

## Setup

Katakana must be an enabled Japanese input mode: **System Settings → Keyboard → Text Input → Edit → Japanese – Romaji → Input modes → Katakana**.

macOS must stop handling Globe taps itself, or both would toggle and cancel out:

**System Settings → Keyboard → "Press 🌐 key to" → Do Nothing**

or

```sh
defaults write com.apple.HIToolbox AppleFnUsageType -int 0
```

The module checks this setting on start and shows a notification while it is not `0`. To return Globe to macOS, disable this module and pick "Change Input Source" again in that setting.

Requires Hammerspoon Accessibility permission. Input source IDs are constants at the top of `init.lua`.
