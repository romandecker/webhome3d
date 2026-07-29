import { HomeRecorder } from "sweethome3dts/HomeRecorder/HomeRecorder";
import type { Home } from "sweethome3dts/SweetHome3D";

/**
 * Serializes a live `Home` back to `.sh3d` zip bytes via the vendor's own
 * `HomeRecorder`/`HomeXMLExporter` — see docs/adr/0011, same "don't hand-roll
 * serialization" reasoning as docs/adr/0002. Mirrors loadHome.ts's promise
 * wrapper around the same recorder's `readHome`.
 */
export function writeHomeToBlob(home: Home, homeName: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    new HomeRecorder().writeHome(home, homeName, {
      homeSaved: (_home, data) => resolve(data),
      homeError: (_status, error) =>
        reject(error instanceof Error ? error : new Error(String(error))),
    });
  });
}
