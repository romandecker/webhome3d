import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin, Rollup } from "vite";

const WORKER = "garden-cache.js";
const ENTRY = "/src/garden/gardenView.ts";

/**
 * Splits the offline cache: the files that only Garden view needs stay out of
 * the precache. A part of the service worker (gardenCache.sw.js) caches them
 * after the first opening.
 */
export function gardenCachePlugin() {
  let gardenFiles = new Set<string>();

  const plugin: Plugin = {
    name: "garden-cache",
    apply: "build",
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).filter((file): file is Rollup.OutputChunk => file.type === "chunk");
      const garden = chunks.find((chunk) => chunk.facadeModuleId?.endsWith(ENTRY));
      if (!garden) this.error(`garden-cache: no chunk for ${ENTRY}`);

      /** A chunk, its static imports and the assets that they name. */
      const filesOf = (name: string, found = new Set<string>()): Set<string> => {
        const chunk = bundle[name];
        if (found.has(name) || chunk?.type !== "chunk") return found;
        found.add(name);
        chunk.viteMetadata?.importedAssets.forEach((asset) => found.add(asset));
        chunk.viteMetadata?.importedCss.forEach((asset) => found.add(asset));
        chunk.imports.forEach((next) => filesOf(next, found));
        return found;
      };
      const app = new Set<string>();
      for (const chunk of chunks) if (chunk.isEntry) filesOf(chunk.fileName, app);
      gardenFiles = new Set([...filesOf(garden.fileName)].filter((file) => !app.has(file)));

      const worker = readFileSync(fileURLToPath(new URL("./gardenCache.sw.js", import.meta.url)), "utf8");
      this.emitFile({
        type: "asset",
        fileName: WORKER,
        source: `self.__GARDEN_FILES = ${JSON.stringify([...gardenFiles])};\n${worker}`,
      });
    },
  };

  return {
    plugin,
    /** A query makes the browser load the script anew for each build. */
    importScripts: [`${WORKER}?v=${Date.now()}`],
    /** For workbox: what the precache must not hold. */
    withoutGardenFiles: async <T extends { url: string }>(entries: T[]) => ({
      manifest: entries.filter((entry) => entry.url !== WORKER && !gardenFiles.has(entry.url)),
      warnings: [] as string[],
    }),
  };
}
