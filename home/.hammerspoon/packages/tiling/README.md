# Tiling

Two-screen tiling for a big external monitor plus the MacBook screen. Windows are
resized to fill space, never put into macOS native full screen.

## Contract

### Screens

- **Laptop** is the built-in display. **Big** is the largest external display.
  Screens are found by role, not by name, so any external monitor works.
- Any other external display is ignored by Left, Right, Up, Down, and auto-full.
- Big has three slots: `full`, `left`, and `right`. The halves split the usable
  area 50/50, leaving the menu bar and Dock visible.
- Laptop has one slot: `full`.

### Shortcuts

The shortcut target is the focused window. A shortcut does nothing when there is
no focused window, or when the window is in native full screen, minimized, or
can't be resized (sheets, dialogs, fixed-size panels).

| Key                 | Window on Big              | Window on Laptop                                     |
| ------------------- | -------------------------- | ---------------------------------------------------- |
| `Ctrl+Option+Return` | Big `full`                 | Laptop `full`                                        |
| `Ctrl+Option+Left`  | Big `left`                 | nothing                                              |
| `Ctrl+Option+Right` | Big `right`                | nothing                                              |
| `Ctrl+Option+Up`    | nothing                    | Big, in the slot it last had there (`full` if none)  |
| `Ctrl+Option+Down`  | Laptop `full`              | nothing                                              |

- Moves are instant, with no animation.
- Pressing the key for the slot the window already has does nothing. Nothing
  cycles or toggles.
- If only one screen is connected, Up and Down do nothing. Return still makes
  the window full.
- Up and Down always mean "to Big" and "to Laptop", wherever the screens are
  arranged.
- A window that can't shrink to a half (because of a minimum size) gets as close
  as macOS allows, starting at that half's edge.

### Last Big slot

- Hammerspoon remembers a window's slot whenever a shortcut places it on Big.
- Down also remembers the window's slot if it was already in one, even if it
  was arranged by hand.
- The memory lasts until the window closes or Hammerspoon reloads.

### Laptop is always full

Any resizable window on the Laptop is made full automatically when it:

- opens there,
- is moved or resized there (once dragging stops and the mouse is released),
- is unminimized there, or
- ends up there after displays change, such as unplugging the big monitor.

Windows are never tiled automatically on Big.

## Configuration

Shortcuts can be changed under **Automations → Tiling → Hotkeys**. Hammerspoon
needs Accessibility permission to move windows.
