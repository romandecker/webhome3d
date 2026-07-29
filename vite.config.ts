import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { syncVendorResourcesPlugin } from "./src/build/syncVendorResourcesPlugin.ts";

const vendorSrc = fileURLToPath(
  new URL("./vendor/sweethome3dts/src", import.meta.url),
);

export default defineConfig({
  plugins: [syncVendorResourcesPlugin()],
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
