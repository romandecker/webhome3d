import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

// Reuses vite.config.ts's sweethome3dts/ alias so test files can import
// modules like viewFactory.ts that pull in vendor engine code directly,
// instead of duplicating that resolution logic here.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "node",
      // The vendored model loaders use the XML parser, whose imports have no
      // file extension. Node cannot resolve them, so Vite must transform it.
      server: { deps: { inline: ["@flyskypie/xml-sax-parser"] } },
      // FilePickerScreen needs real HTMLElement/customElements globals to
      // test its DOM wiring; every other test stays on the faster plain-node
      // environment. PlanViewerScreen can't get the same treatment — it
      // pulls in the vendor SweetHome3D engine, which depends on globals
      // (a `java.*` shim, WebGL canvas) that don't work under jsdom.
      environmentMatchGlobs: [["src/app/pickerScreen.test.ts", "jsdom"]],
      include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    },
  }),
);
