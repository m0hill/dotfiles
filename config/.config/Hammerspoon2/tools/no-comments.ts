type Range = [number, number]
type Comment = { type: string; range: Range; loc: unknown }
type Fixer = { removeRange(range: Range): unknown }
type Report = { loc: unknown; message: string; fix(fixer: Fixer): unknown }
type Context = { sourceCode: { text: string; getAllComments(): Comment[] }; report(report: Report): void }

function rangeToRemove(text: string, [start, end]: Range): Range {
  const from = start - (/[ \t]*$/.exec(text.slice(0, start))?.[0].length ?? 0)
  const startsLine = from === 0 || text[from - 1] === "\n"
  const newline = /^[ \t]*\r?\n/.exec(text.slice(end))?.[0].length ?? 0
  return [from, startsLine ? end + newline : end]
}

const noComments = {
  meta: { type: "suggestion", fixable: "code", schema: [] },
  create: ({ sourceCode, report }: Context) => ({
    Program() {
      for (const { type, range, loc } of sourceCode.getAllComments()) {
        if (type === "Shebang") continue
        report({
          loc,
          message: "Comments aren't allowed. Say it with the code instead.",
          fix: (fixer) => fixer.removeRange(rangeToRemove(sourceCode.text, range)),
        })
      }
    },
  }),
}

export default { meta: { name: "local" }, rules: { "no-comments": noComments } }
