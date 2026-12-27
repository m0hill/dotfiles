# Hammerspoon 2 agent instructions

This is a live, symlinked config: edits in `src/` are compiled and take effect at the next reload. Never edit `build/`. Never print clipboard contents or files under
`~/.local/state/hammerspoon2/clipboard`.

## Modules

- A module exports a `ModuleDefinition` (`src/types.ts`) and is listed in `src/main.ts`. `create()` has no side effects; `start()` creates
  things and `stop()` releases all of them. Hammerspoon keeps started objects alive without a reference, so anything missed keeps running.
- After an `await`, check that the module is still running and the result is still wanted.
- Save settings through `context`. Declare hotkeys in the definition so they can be changed from the menu.
- Use `src/lib/hud.ts` for immediate feedback and `src/lib/notify.ts` for results that arrive later.
- `menu()` only builds the menu. Fetch fresh data in `prepareMenu()`.
- Import with the `.ts` extension, so Node can run the tests without a build.
- Consume a key only when acting on it, and consume its release too.
- Keep parsing, ranking and protocols in files that don't use `hs`, with tests in `tests/`.

## API and checks

- The API reference is `/Applications/Hammerspoon 2.app/Contents/Resources/hammerspoon.d.ts`; `tsconfig.json` type-checks against it.
- Run the tests and type check in README.md, then reload.
- `hs2` runs its input one line at a time. For more than a line, `require()` a JavaScript file by absolute path. The controller is
  `automations`, for example `automations.module("launcher")`.
- Don't change the real clipboard, run the user's scripts or change Spotify's volume just to test.
