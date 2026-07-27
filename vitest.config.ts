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
      include: ["src/**/*.test.ts"],
    },
  }),
);
