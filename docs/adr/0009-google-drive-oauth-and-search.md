# Google Drive integration: OAuth `drive` scope + hand-rolled search, not the Picker

Google Drive is an additive second file source (alongside the local-file
input — [ADR-0006](./0006-entry-point-and-app-structure.md)), needed because
the user switches between several `.sh3d` files often and wants a "recent
files" list, not just a single last-opened file. This is a single-user app, so
it needs no Google app verification. The OAuth consent screen is published "In
production" (see "Sign-in persistence" below).

File access is a plain search box against the Drive REST API directly
(`driveBrowser.ts` + `pickerScreen.ts`), not the Google Picker: `GET
/drive/v3/files?q=...` for `.sh3d` files by name, with downloads through the
same `files.get?alt=media` call recent-file reopens use. This needs the full
`drive` scope, not `drive.file` — `drive.file`'s `files.list` is
server-enforced to only see picker-granted/app-created files, and there's no
Picker anymore to grant them.

## Considered options

**Google Picker**, in two forms, both rejected: the official
`@googleworkspace/drive-picker-element` web component, then (after ruling out
browser extensions via Incognito, an `app-id`-as-project-ID misconfiguration,
an API-key referrer-restriction misconfiguration, and a corporate-network
hypothesis the user confirmed didn't apply) a hand-rolled classic
`google.picker` JS API integration with an explicit `PickerBuilder.setOrigin()`
call (Google's docs name omitting that call as a cause of exactly this
symptom). Both consistently rendered a blank dialog in real-browser testing —
OAuth consent succeeded, the file-browser iframe never painted. No further
hypothesis was found; the root cause was never identified. Rather than keep
debugging a third-party embed, the Picker was dropped entirely.

## Consequences

- No API key or app ID is needed anymore — those were Picker-only
  requirements. Only the OAuth client ID remains, in
  `src/app/googleDriveConfig.ts`, **committed directly to source**: unlike the
  Cloudflare deploy token, it isn't secret for a browser-based app — access is
  gated by the OAuth client's authorized JavaScript origins allowlist, not by
  hiding the ID. The manual one-time Cloud Console setup that produces this
  value is in `README.md`'s "Setting up Google Drive integration" section.
- **Recent-file reopen uses a second, independent OAuth token client**
  (`driveAuth.ts`, via `google.accounts.oauth2.initTokenClient()`, loaded on
  demand), not the `<drive-picker>` element. The implicit flow has no refresh
  token — a new access token (~1hr lifetime) can only be obtained via a real
  user gesture, never silently in the background. Each recent-file list
  item's click *is* that gesture. `driveAuth.ts`'s `getAccessToken()` is the
  single token source for search, initial download, and recent-file reopens
  alike, and must be called synchronously from a user gesture. Typing in the search field is no
  such gesture, so the search uses `getCachedAccessToken()`, which never starts
  a sign-in.
- **Access tokens are kept in `localStorage`** until they expire. See
  "Sign-in persistence" below.
- **Recent-files list**: up to 10 entries (`id`, `name`, `lastOpened`),
  most-recent-first, in `localStorage` under `webhome3d.recentFiles.v1`
  (`recentFiles.ts`, same injectable-storage pattern as `settings.ts`). An
  entry also holds the last view
  ([ADR-0015](./0015-recent-plans-open-from-the-cached-copy-first.md)). No
  thumbnails/`iconUrl` — not worth the complexity for a handful of files.
  Local-file opens are never added to this list. Each entry has a button that
  removes it and its cached copy from the device. It never changes Drive.
- **A dead recent-file entry is silently removed**
  from the list, not shown with a persistent error state — a stale entry with
  no way to clean it up is worse than it quietly disappearing; the user can
  always re-search for it if it still exists. Surfaced via
  `DriveFileNotFoundError` in `driveDownload.ts`. An entry is dead after a 404.
  It is also dead if a read gets a 403 with the reason
  `insufficientFilePermissions` or `appNotAuthorizedToFile`. Drive also sends
  403 for rate and quota limits, so every other 403 is a temporary failure. A
  403 on an upload never removes an entry, because a read-only user gets it.
- **Search is a flat list filtered by filename** (`name contains '.sh3d'`),
  not a folder-tree browser, and not filtered by MIME type — `.sh3d` files
  don't have a predictable, distinguishing Drive-reported MIME type; a bad
  match surfaces the same `loadHomeFromUrl` parse error a bad local file
  would. Results are capped at 25 with no pagination, on a
  few-files-per-personal-Drive assumption.

## Sign-in persistence

Drive access must last longer, and the app has no server. A server could hold a
refresh token. The owner chose the small option instead: keep the access token
until it expires, and make the next sign-in almost invisible.

### History of the token storage

1. Memory only. Each page refresh opened a new OAuth popup. This was too
   annoying.
2. `sessionStorage`. The token survived a refresh, but not a closed tab. This
   limited the time that the token stayed in web storage.
3. `localStorage` (current). On a phone, the system closes tabs and installed
   apps often. Each time meant a new sign-in.

### Decisions

- `driveAuth.ts` keeps the token in `localStorage` under
  `webhome3d.driveToken.v1` until its real expiry, minus a safety margin. It
  removes an expired or malformed entry. All tabs use the same token.
- A sign-in passes `prompt: ""`. The default, `select_account`, shows the
  account chooser each time.
- It also passes `login_hint`, the email address of the account. The app reads
  the address from Drive `about.get` after a sign-in. The existing scope is
  enough. The address stays in `localStorage`.
- The settings dialog has "Sign out of Google Drive". It removes the token and
  the address. The next sign-in shows the account chooser. It revokes nothing
  at Google, because a revoke brings back the full consent screen.
- A 401 from Drive removes the token. The next tap signs in again. A 403 keeps
  the token.
- A sign-in still needs a tap. The app never starts one in the background.

### Trade-off

A token with full access to the Drive stays in web storage for up to one hour,
also after the tab closes. Any script on the app's origin can read it. Another
person with the unlocked device can use it in that hour. "Sign out of Google
Drive" removes it from the device, but Google still accepts it until it expires.
