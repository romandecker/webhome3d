import "@flyskypie/j4ts-awtgeom";
import "@flyskypie/j4ts-batik-svgpathparser";
import "@flyskypie/j4ts-swingundo";
import { loadHomeFromUrl } from "../src/engine/loadHome.js";
import { mountViewer } from "../src/engine/mountViewer.js";
import { getTotalFloorAreaM2 } from "../src/engine/dimensions.js";

const statusEl = document.getElementById("status") as HTMLElement;

loadHomeFromUrl("/sample.sh3d", (progress) => {
  statusEl.textContent = `Loading… ${Math.round(progress.percentage * 100)}%`;
})
  .then((home) => {
    const mounted = mountViewer(home, "home-plan", "home-3d-view");
    // Debug hook for the Playwright de-risking spike only — not part of the
    // shipped app surface.
    (window as unknown as { __webhome3dDebug: unknown }).__webhome3dDebug =
      mounted;
    const levelCount = home.getLevels().length || 1;
    const totalAreaM2 = getTotalFloorAreaM2(home);
    statusEl.textContent =
      `Loaded "${home.getName() ?? "sample"}" — levels: ${levelCount}, ` +
      `rooms: ${home.getRooms().length}, walls: ${home.getWalls().length}, ` +
      `furniture: ${home.getFurniture().length}, floor area: ${totalAreaM2.toFixed(1)} m²`;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    statusEl.textContent = `Error: ${message}`;
    console.error(error);
  });
