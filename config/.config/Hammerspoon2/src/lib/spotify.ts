export const isSpotifyRunning = () => hs.application.matchingBundleID("com.spotify.client") !== null

export async function tellSpotify(script: string): Promise<unknown> {
  const answer = await hs.osascript.applescript(`tell application "Spotify"\n${script}\nend tell`)
  if (!answer.success) throw new Error(answer.raw)
  const result: unknown = answer.result
  return result
}
