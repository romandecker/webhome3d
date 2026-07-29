/**
 * Baked in at build/dev-server start time via vite.config.ts's `define`
 * (git short SHA + build timestamp). Shown as a small corner label in the
 * picker screen so a deployed version can be told apart from another — the
 * PWA's service worker (registerType: "autoUpdate") can otherwise keep
 * serving a stale app shell for a while after a new deploy with no visible
 * sign anything changed.
 */
declare const __BUILD_SHA__: string;
declare const __BUILD_TIME__: string;

export interface BuildInfo {
  sha: string;
  builtAt: string;
}

export const BUILD_INFO: BuildInfo = { sha: __BUILD_SHA__, builtAt: __BUILD_TIME__ };

/** e.g. "a1b2c3d · 2026-07-29 20:49" from a SHA and an ISO timestamp. */
export function formatBuildInfo(info: BuildInfo): string {
  return `${info.sha} · ${info.builtAt.slice(0, 16).replace("T", " ")}`;
}
