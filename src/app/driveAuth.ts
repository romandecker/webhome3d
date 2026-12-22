import { GOOGLE_DRIVE_CLIENT_ID } from "./googleDriveConfig.ts";

/**
 * Full Drive access, not `drive.file` — the custom browser (driveBrowser.ts)
 * needs to search/list files the app didn't create, which `drive.file`'s
 * files.list scoping (server-enforced, not just a client restriction) does
 * not allow without a Picker grant. See docs/adr/0009 for the full history
 * (Picker, both the npm web component and a hand-rolled classic-API version,
 * kept rendering a blank dialog).
 */
const SCOPE = "https://www.googleapis.com/auth/drive";

/**
 * Treat a cached token as unusable slightly before its real expiry so a
 * download that starts right at the boundary doesn't race the token dying
 * mid-request.
 */
const EXPIRY_SAFETY_MARGIN_MS = 60_000;

/**
 * `sessionStorage`, not `localStorage`: survives a page refresh (so a
 * refresh mid-session doesn't force a new OAuth popup) but still clears on
 * tab close, capping how long a full-Drive-access bearer token can sit in
 * web storage. See docs/adr/0009-google-drive-oauth-and-search.md.
 */
const TOKEN_STORAGE_KEY = "webhome3d.driveToken.v1";

interface CachedToken {
  value: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = readStoredToken();
let gisLoadPromise: Promise<void> | null = null;

/**
 * Called once a token has been obtained (by `getAccessToken` itself, or by
 * anything else that gets handed one) so a same-session reopen shortly
 * after — including one after a page refresh — can reuse it without a
 * second prompt.
 */
export function rememberAccessToken(
  accessToken: string,
  expiresInSeconds: number,
): void {
  cachedToken = {
    value: accessToken,
    expiresAt: Date.now() + expiresInSeconds * 1000 - EXPIRY_SAFETY_MARGIN_MS,
  };
  sessionStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(cachedToken));
}

/**
 * Loads the sign-in script before the first tap that needs it. A large cached
 * plan can block the page for seconds, and a late popup is blocked.
 */
export function preloadGoogleIdentityServices(): void {
  loadGoogleIdentityServices().catch((error: unknown) => console.warn(error));
}

/**
 * Returns a valid Drive access token: the cached one if it's still valid,
 * otherwise a freshly requested one via a Google Identity Services token
 * client.
 *
 * Must be called synchronously from a user gesture (e.g. a click handler) —
 * the implicit-flow token client has no refresh token and cannot silently
 * refresh in the background. See docs/adr/0009-google-drive-oauth-and-search.md.
 */
export async function getAccessToken(): Promise<string> {
  const cached = getCachedAccessToken();
  if (cached) return cached;

  await loadGoogleIdentityServices();
  const google = window.google;
  if (!google) {
    throw new Error("Google Identity Services failed to load");
  }

  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_DRIVE_CLIENT_ID,
      scope: SCOPE,
      callback: (response) => {
        if (!response.access_token || !response.expires_in) {
          reject(new Error("Google sign-in returned no access token"));
          return;
        }
        rememberAccessToken(response.access_token, response.expires_in);
        resolve(response.access_token);
      },
      error_callback: (error) => {
        reject(error instanceof Error ? error : new Error("Google sign-in was cancelled or failed"));
      },
    });
    client.requestAccessToken();
  });
}

function getCachedAccessToken(): string | null {
  if (!cachedToken || cachedToken.expiresAt <= Date.now()) {
    if (cachedToken) {
      cachedToken = null;
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    return null;
  }
  return cachedToken.value;
}

function readStoredToken(): CachedToken | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as CachedToken).value === "string" &&
      typeof (parsed as CachedToken).expiresAt === "number"
    ) {
      return parsed as CachedToken;
    }
    return null;
  } catch {
    return null;
  }
}

function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => {
      // Lets a later tap try again, e.g. after the device was offline.
      gisLoadPromise = null;
      script.remove();
      reject(new Error("Failed to load Google Identity Services"));
    });
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}
