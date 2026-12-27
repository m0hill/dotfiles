# Dictation

Records with `sox`, then transcribes with Parakeet Ultra in `helper/`, a Swift program that uses FluidAudio. It needs Apple silicon.

## Set up the helper

From this folder:

```sh
swift build -c release --package-path helper
bin=~/Library/Application\ Support/Hammerspoon/STT/bin
mkdir -p "$bin" && cp helper/.build/release/stt-helper "$bin/"
"$bin/stt-helper" status
```

Then turn on Dictation in the menu and choose Download Model (about 620 MB). The model and the helper stay in
`~/Library/Application Support/Hammerspoon/STT`, a path built into the helper that predates Hammerspoon 2.

## How it stays fast

Recording starts before anything else, so the first word isn't lost. The model loads while you talk: the helper starts with `--wait` and
transcribes when it reads `transcribe` from stdin, once `rec` has finished the file. Nothing stays in memory between dictations.
