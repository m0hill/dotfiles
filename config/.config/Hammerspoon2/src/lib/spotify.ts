export const isSpotifyRunning = () => hs.application.matchingBundleID("com.spotify.client") !== null

/**
 * @param script AppleScript to run inside `tell application "Spotify"`, which starts Spotify if it isn't running
 * @returns What the script returned
 * @throws If the script failed
 */
export async function tellSpotify(script: string): Promise<unknown> {
  const answer = await hs.osascript.applescript(`tell application "Spotify"\n${script}\nend tell`)
  if (!answer.success) throw new Error(answer.raw)
  const result: unknown = answer.result
  return result
}
