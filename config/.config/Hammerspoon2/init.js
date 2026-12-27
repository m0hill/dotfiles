const BUN_PATHS = ["~/.local/share/mise/shims/bun", "/opt/homebrew/bin/bun", "~/.bun/bin/bun"]
const CONFIG_DIR = hs.appinfo.configDir
const OUTPUT = `${CONFIG_DIR}/build/main.js`
const TIMEOUT_SECONDS = 15

hs.ipc.start()

function compile() {
  const bun = BUN_PATHS.map((path) => path.replace("~", hs.fs.homeDirectory())).find((path) => hs.fs.exists(path))
  if (!bun) return "Bun is not installed"
  let output = ""
  const args = ["build", `${CONFIG_DIR}/src/main.ts`, "--target=node", "--format=cjs", `--outfile=${OUTPUT}`]
  const report = (exitCode) => {
    if (exitCode !== 0) console.error(output)
  }
  const task = hs.task.create(bun, args, report, null, (_stream, data) => {
    output += data
  })
  task.workingDirectory = CONFIG_DIR
  task.start()
  if (!task.blockUntilExit(TIMEOUT_SECONDS)) {
    task.terminate()
    return "Bun took too long"
  }
  return task.terminationStatus === 0 ? null : "The source has a mistake. See the Console."
}

const failure = compile()
if (failure) {
  console.error(`Hammerspoon config: ${failure}`)
  hs.ui.alert(`Running the last working config. ${failure}`).duration(5).show()
}
require("./build/main.js")
