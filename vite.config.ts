import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { gardenCachePlugin } from "./src/build/gardenCachePlugin.ts";
import { syncVendorResourcesPlugin } from "./src/build/syncVendorResourcesPlugin.ts";

const vendorSrc = fileURLToPath(
  new URL("./vendor/sweethome3dts/src", import.meta.url),
);

function readGitSha(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    // No .git available (e.g. a source-only deploy artifact) — not worth
    // failing the build over a version label.
    return "unknown";
  }
}

const gardenCache = gardenCachePlugin();

export default defineConfig({
  // Baked into buildInfo.ts as a corner version label — see its own doc
  // comment for why. Evaluated once per `vite`/`vite build`/`vitest`
  // process start, not per request.
  define: {
    __BUILD_SHA__: JSON.stringify(readGitSha()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    syncVendorResourcesPlugin(),
    gardenCache.plugin,
    // App-shell half of the PWA offline story (see issue #8) — precaches
    // every built asset plus the engine resources under public/lib/
    // (localization JSON, cursor/pattern PNGs) so the shell loads with no
    // network after a first successful visit. The other half — caching the
    // last-opened file(s) themselves — is handled separately in
    // fileCache.ts, since those come from Drive/local-disk at runtime
    // rather than being build output. The files of Garden view are an
    // exception, see gardenCachePlugin.ts.
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "icon-192.png", "icon-512.png"],
      workbox: {
        // Defaults only cover js/css/html/ico/png/svg; the vendored engine
        // also ships localization strings as .json.
        globPatterns: ["**/*.{js,css,html,ico,png,svg,json,woff2}"],
        // Files on the server, not pages of the app (public/licenses.html).
        navigateFallbackDenylist: [/^\/license-texts\//],
        // The vendored engine's main bundle exceeds workbox's 2MB default.
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        // Garden view files are cached after the first opening, not at install.
        importScripts: gardenCache.importScripts,
        manifestTransforms: [gardenCache.withoutGardenFiles],
      },
      manifest: {
        name: "webhome3d",
        short_name: "webhome3d",
        description: "View and scratch-edit SweetHome3D floor plans on the go",
        start_url: "/",
        display: "standalone",
        background_color: "#fbfaf5",
        theme_color: "#fbfaf5",
        icons: [
          // PNG sizes alongside the SVG: some Android/Chrome versions still
          // require a raster icon set to offer the install prompt/WebAPK,
          // even though SVG-only is otherwise valid per spec.
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "sweethome3dts/": `${vendorSrc}/`,
    },
    // The vendored engine (vendor/sweethome3dts) has its own node_modules
    // with its own copies of these packages. Because vendor/sweethome3dts/src
    // files are imported directly (via the alias above) rather than through
    // vendor's own build, Node/Vite's default resolution would otherwise
    // find the *nested* vendor/sweethome3dts/node_modules copies first (they
    // are physically closer to the importing files) instead of the root
    // node_modules copies that we actually pin versions for and patch (see
    // patches/@flyskypie+xml-sax-parser+0.1.2.patch, which fixes several
    // "missing super() call" bugs in that package — those fixes only exist
    // in the root copy). Deduping forces resolution to the single root copy.
    dedupe: [
      "@flyskypie/j4ts-awtgeom",
      "@flyskypie/j4ts-batik-svgpathparser",
      "@flyskypie/j4ts-swingundo",
      "@flyskypie/xml-sax-parser",
      "big.js",
      "gl-matrix",
      "jszip",
    ],
  },
});
