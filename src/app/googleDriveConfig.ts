/**
 * OAuth client ID, from Google Cloud Console ("APIs & Services" >
 * "Credentials"). Not secret for a browser-based app — access is gated by
 * the authorized JavaScript origins configured on the OAuth client, not by
 * keeping this value hidden, so it's safe to commit (unlike the Cloudflare
 * deploy token, which is a GitHub secret). See README.md "Setting up Google
 * Drive integration" for the one-time Cloud Console setup that produces this
 * value, then fill it in below.
 *
 * No app ID or API key here anymore — those were only needed by the Google
 * Picker, which has been replaced by a hand-rolled search UI
 * (driveBrowser.ts) that talks to the Drive REST API directly with just an
 * OAuth access token.
 */
export const GOOGLE_DRIVE_CLIENT_ID: string =
  "634756778332-9gok44pdllopn64lmocserfdeaokp9qk.apps.googleusercontent.com";

export function isGoogleDriveConfigured(): boolean {
  return GOOGLE_DRIVE_CLIENT_ID !== "";
}
