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
 * `localStorage`, so that the token outlives the tab and the installed app, up
 * to its real expiry. See docs/adr/0009 for the trade-off.
 */
const TOKEN_STORAGE_KEY = "webhome3d.driveToken.v1";
/** The email address of the signed-in account, for `login_hint`. */
const ACCOUNT_STORAGE_KEY = "webhome3d.driveAccount.v1";
/** Set by a sign-out: the next sign-in must show the account chooser. */
const SIGNED_OUT_STORAGE_KEY = "webhome3d.driveSignedOut.v1";

interface CachedToken {
  value: string;
  expiresAt: number;
}

/** The copies in memory keep sign-in and sign-out working when storage throws. */
let cachedToken: CachedToken | null = readStoredToken();
let signedOut = false;
let gisLoadPromise: Promise<void> | null = null;

// Another tab signed in or out, so the copies in memory are stale.
globalThis.addEventListener?.("storage", (event) => {
  const { key, newValue } = event as StorageEvent;
  if (key === null || key === TOKEN_STORAGE_KEY) cachedToken = null;
  if (key === SIGNED_OUT_STORAGE_KEY && newValue === null) signedOut = false;
});

function rememberAccessToken(accessToken: string, expiresInSeconds: number): void {
  cachedToken = {
    value: accessToken,
    expiresAt: Date.now() + expiresInSeconds * 1000 - EXPIRY_SAFETY_MARGIN_MS,
  };
  writeStorage(TOKEN_STORAGE_KEY, JSON.stringify(cachedToken));
  signedOut = false;
  writeStorage(SIGNED_OUT_STORAGE_KEY, null);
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

  const accountEmail = readStorage(ACCOUNT_STORAGE_KEY);
  const chooseAccount = signedOut || readStorage(SIGNED_OUT_STORAGE_KEY) !== null;

  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_DRIVE_CLIENT_ID,
      scope: SCOPE,
      // The GIS default is "select_account", which shows the chooser each time.
      prompt: chooseAccount ? "select_account" : "",
      ...(accountEmail !== null && { login_hint: accountEmail }),
      callback: (response) => {
        if (!response.access_token || !response.expires_in) {
          reject(new Error("Google sign-in returned no access token"));
          return;
        }
        rememberAccessToken(response.access_token, response.expires_in);
        resolve(response.access_token);
        void rememberAccountEmail(response.access_token);
      },
      error_callback: (error) => {
        reject(error instanceof Error ? error : new Error("Google sign-in was cancelled or failed"));
      },
    });
    client.requestAccessToken();
  });
}

/** The token if there is a valid one. Never starts a sign-in. */
export function getCachedAccessToken(): string | null {
  if (!cachedToken || cachedToken.expiresAt <= Date.now()) {
    cachedToken = readStoredToken();
  }
  return cachedToken?.value ?? null;
}

/** Whether `signOutOfDrive` has something to clear. */
export function hasDriveSignIn(): boolean {
  return getCachedAccessToken() !== null || readStorage(ACCOUNT_STORAGE_KEY) !== null;
}

/**
 * Forgets the token and the account on this device. Revokes nothing at Google:
 * a revoke would bring back the full consent screen.
 */
export function signOutOfDrive(): void {
  cachedToken = null;
  signedOut = true;
  writeStorage(TOKEN_STORAGE_KEY, null);
  writeStorage(ACCOUNT_STORAGE_KEY, null);
  writeStorage(SIGNED_OUT_STORAGE_KEY, "1");
}

/**
 * `fetch` with the token in the `Authorization` header. A 401 means that the
 * token is revoked or invalid, so it is dropped and the next tap signs in
 * again. A 403 says nothing about the token.
 */
export async function driveFetch(
  url: string,
  accessToken: string,
  init: Omit<RequestInit, "headers"> & { headers?: Record<string, string> } = {},
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) dropToken(accessToken);
  return response;
}

/** Keeps a newer token, also one that another tab just stored. */
function dropToken(accessToken: string): void {
  if (cachedToken?.value === accessToken) cachedToken = null;
  if (readStoredToken()?.value === accessToken) writeStorage(TOKEN_STORAGE_KEY, null);
}

/** Runs beside the user's action, so it must not fail or log anything. */
async function rememberAccountEmail(accessToken: string): Promise<void> {
  try {
    const response = await driveFetch(
      "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
      accessToken,
    );
    if (!response.ok) return;
    const body = (await response.json()) as { user?: { emailAddress?: unknown } };
    const email = body.user?.emailAddress;
    // Not after a sign-out or another sign-in in the meantime.
    const isCurrent =
      readStorage(SIGNED_OUT_STORAGE_KEY) === null && getCachedAccessToken() === accessToken;
    if (typeof email === "string" && isCurrent) {
      writeStorage(ACCOUNT_STORAGE_KEY, email);
    }
  } catch {
    // Without the address, the next sign-in has no `login_hint`.
  }
}

/** Removes an expired or malformed entry. */
function readStoredToken(): CachedToken | null {
  const raw = readStorage(TOKEN_STORAGE_KEY);
  if (raw === null) return null;
  try {
    const { value, expiresAt } = JSON.parse(raw) as Partial<CachedToken>;
    if (typeof value === "string" && typeof expiresAt === "number" && expiresAt > Date.now()) {
      return { value, expiresAt };
    }
  } catch {
    // Not JSON, or `null`.
  }
  writeStorage(TOKEN_STORAGE_KEY, null);
  return null;
}

// Storage throws when the browser blocks it or it is full.
function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // The copy in memory still works for this page.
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
