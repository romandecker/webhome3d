import "./vendorGlobalCompat.js";
import { HomeRecorder } from "sweethome3dts/HomeRecorder/HomeRecorder";
import type { Home } from "sweethome3dts/SweetHome3D";

export interface HomeLoadProgress {
  info: string;
  percentage: number;
}

/**
 * Loads a Home from any URL the engine's ZIP reader can fetch, including
 * a `blob:` URL created via `URL.createObjectURL(file)` for a locally
 * selected or Drive-downloaded .sh3d file.
 */
export function loadHomeFromUrl(
  url: string,
  onProgress?: (progress: HomeLoadProgress) => void,
): Promise<Home> {
  return new Promise((resolve, reject) => {
    new HomeRecorder().readHome(url, {
      homeLoaded: resolve,
      homeError: reject,
      progression: (_part, info, percentage) => {
        onProgress?.({ info, percentage });
      },
    });
  });
}
