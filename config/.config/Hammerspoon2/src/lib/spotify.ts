export const isSpotifyRunning = () => hs.application.matchingBundleID("com.spotify.client") !== null;

/** @param script AppleScript to run inside `tell application "Spotify"`, which starts Spotify if it isn't running */
export const tellSpotify = (script: string) => hs.osascript.applescript(`tell application "Spotify"\n${script}\nend tell`);
