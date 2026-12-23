/**
 * Minimal ambient types for the one Google browser global we load via a
 * plain `<script>` tag (Google Identity Services) — no `@types` package
 * covers this, and we deliberately don't depend on any npm wrapper for it.
 * See driveAuth.ts. Drive itself is accessed via plain `fetch` calls to the
 * REST API (driveDownload.ts, driveBrowser.ts), not a client library.
 */
export {};

declare global {
  interface GoogleTokenResponse {
    access_token?: string;
    expires_in?: number;
  }

  interface GoogleTokenClient {
    requestAccessToken(overridableConfig?: { prompt?: string }): void;
  }

  interface GoogleAccountsOauth2 {
    initTokenClient(config: {
      client_id: string;
      scope: string;
      prompt?: string;
      login_hint?: string;
      callback: (response: GoogleTokenResponse) => void;
      error_callback?: (error: unknown) => void;
    }): GoogleTokenClient;
  }

  interface Window {
    google?: {
      accounts: { oauth2: GoogleAccountsOauth2 };
    };
  }
}
