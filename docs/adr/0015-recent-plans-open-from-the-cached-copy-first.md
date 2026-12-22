# Recent plans open from the cached copy first

Today a tap on a recent plan always downloads the full file from Drive. The
cached copy is used only when the device is offline. Plans can be large: one real
plan is 59 MB uncompressed and 15 MB compressed. This is slow on a phone.

Status: accepted, not built yet.

## Decisions

- **Open the cached copy at once, if there is one.** The app then compares its
  `modifiedTime` with Drive in the background.
- **Never replace the open plan automatically.** If Drive has a newer version,
  the app shows "Newer version available" with a reload action. If the user has
  unsaved edits, the app warns that a reload discards them.
- **The cache stores `modifiedTime` with the file bytes.** This value is the Drive
  provenance of the open plan. A cached entry without it is downloaded again.
- **A successful Save updates the cached copy** and its `modifiedTime`.
- **The app remembers the last view of each recent plan** and opens it again.

## Considered options

**Ask Drive first, and download only after a change.** Rejected: each open waits
for sign-in and network.

**Keep the full download.** Rejected: it is slow, and often gets the same bytes
again.

## Consequences

- The conflict guard of
  [ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md) still
  works. It compares Drive with the version that the user opened.
- The user can see an older version for a short time. The app must show this
  state clearly.
- This changes the rule in `pickerScreen.ts` that a cached copy has no Drive
  provenance.
- If sign-in fails or is cancelled, the plan stays open. The app shows that it
  could not check for a newer version.
- "Save and compress" in desktop SweetHome3D also makes the download smaller. It
  needs no change in this app.
