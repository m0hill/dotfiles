# Hammerspoon 2 agent instructions

This is a live, symlinked config: edits in `src/` are compiled and take effect at the next reload. Never edit `build/`. Never print clipboard contents or files under
`~/.local/state/hammerspoon2/clipboard`.

## Modules

- A module exports a `ModuleDefinition` (`src/types.ts`) and is listed in `src/main.ts`. `start(context)` runs each time it is turned on
  and returns what it shows in the menu, if anything. `src/app/module.ts` turns a definition into something that starts and stops itself.
- Hammerspoon keeps started objects alive without a reference, so give everything `start()` creates to the context's lifetime
  (`src/lib/lifetime.ts`): `timer()`, `listen()`, `watchEvents()`, or `onEnd()` for anything else. There is no `stop()`.
- After an `await`, check `context.isActive()` and that the result is still wanted.
- Handle a promise's failure where it starts, or inside the function. Write `void` before a call only when the function handles its own errors.
- Never write comments or JSDoc. The linter rejects them, and `bun lint --fix` removes them. Use clear names instead.
- Treat anything from outside as `unknown` and check it with [Valibot](https://valibot.dev); don't use `any` or `as` to skip that.
- Save settings through `context.setting(key, fallback, schema)`. Bind keys with `context.shortcut(spec, action)`, so they can be changed from the menu.
- In the launcher, a source of results gives items whose rows say what they do (`launcher/item.ts`). The launcher only ranks and shows them.
- Use `src/lib/hud.ts` for immediate feedback and `src/lib/notify.ts` for results that arrive later.
- `menu()` only builds the menu. Fetch fresh data in `prepareMenu()`.
- Import with the `.ts` extension.
- Consume a key only when acting on it, and consume its release too.

## API and checks

- The API reference is `/Applications/Hammerspoon 2.app/Contents/Resources/hammerspoon.d.ts`; `tsconfig.json` type-checks against it.
- Run the checks in README.md, then reload. Bun does all of them; don't add Prettier, ESLint or TypeScript.
- Never add automated tests, such as unit tests or a `tests/` folder. Test a change for real: use it in the running Hammerspoon through `hs2`.
- `hs2` runs its input one line at a time. For more than a line, `require()` a JavaScript file by absolute path. The modules
  are in `automations.modules`, and `automations.buildMenu()` gives the menu, whose items can be run with `fn()`.
- Don't change the real clipboard, run the user's scripts or change Spotify's volume just to test.
