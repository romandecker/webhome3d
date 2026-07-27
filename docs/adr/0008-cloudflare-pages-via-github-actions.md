# Hosting: Cloudflare Pages via GitHub Actions, not native git integration

The app has no server-side component, now or after Drive integration —
confirmed by code inspection (nothing in `src/` calls
`fetch`/`XMLHttpRequest`/reads `process.env` for anything server-side) and by
how Google's Drive API works for a browser app: client-side OAuth, no client
secret, an access token held entirely in the browser
([ADR-0009](./0009-google-drive-oauth-and-search.md)). The whole app is a
static site, hosted on **Cloudflare Pages** at the free `webhome3d.pages.dev`
subdomain (no custom domain).

This superseded an earlier tentative choice of Vercel or Netlify, made before
a dedicated deployment-focused session settled the details below.

Deploy mechanism is **GitHub Actions builds, `wrangler pages deploy`
pushes** — not Cloudflare's native git integration. Cloudflare Pages' own
git-clone-and-build step has community-reported flakiness with git
submodules, which this repo has (`vendor/sweethome3dts`); the user's own past
successful use of Cloudflare's native git integration was confirmed to be on
repos with no submodules, so that flakiness risk specifically hadn't been
tested for this repo. GitHub Actions' `actions/checkout@v4` with
`submodules: recursive` is solid, so Actions was chosen over just trying
native integration first.

Further decisions from the same session:

- **Trigger**: auto-deploy on every push to `main`, no manual gate — solo
  project, no separate release process to remember. Cloudflare Pages keeps
  deployment history for one-click rollback if needed.
- **Access**: fully public, no Cloudflare Access gate. No data ever reaches a
  server, so there's no exposure risk from being public, and a `pages.dev`
  subdomain isn't guessable/discoverable.
- **Quality gate**: CI runs `npm run typecheck` and `npm test` before
  deploying; either failing blocks the deploy.
- **Node version pinned to `22.18.0`** in CI (matches local dev) rather than a
  floating `22.x`, for reproducibility.

Implemented as `.github/workflows/deploy.yml`. The manual one-time Cloudflare
API token / GitHub secrets / `wrangler pages project create` setup this
requires is in `README.md`'s "Deploying" section (nothing there can be done by
an agent without the user's own Cloudflare/GitHub credentials).

## Consequences

- `https://webhome3d.pages.dev` is the domain to register as an authorized
  JavaScript origin for the Drive OAuth client
  ([ADR-0009](./0009-google-drive-oauth-and-search.md)) — changing it later
  means revisiting that OAuth config.
- A broken push blocks on CI, not on the deploy step silently failing —
  typecheck/test failures never reach the live URL.
- Deploy debugging should start from Actions run logs, not the Cloudflare
  Pages dashboard's own build log, since Cloudflare never runs the build.
