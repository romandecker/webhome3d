/** Lowers the resolution, then the amount of grass, if the frame rate is low. */

export interface Quality {
  pixelRatio: number;
  blades: number;
}

const FRAMES = 80;
const MIN_PIXEL_RATIO = 0.8;
const MIN_BLADES = 15_000;
/** A longer frame is a pause, not a slow picture. */
const PAUSE_SECONDS = 0.5;

/** Returns a function that takes the time of each frame and changes `quality`. */
export function createQualityGovernor(quality: Quality): (seconds: number) => void {
  let time = 0;
  let frames = 0;
  return (seconds) => {
    if (seconds <= 0 || seconds > PAUSE_SECONDS) return;
    time += seconds;
    if (++frames < FRAMES) return;
    const rate = frames / time;
    time = frames = 0;
    if (rate < 27 && quality.pixelRatio > MIN_PIXEL_RATIO) {
      quality.pixelRatio = Math.max(MIN_PIXEL_RATIO, quality.pixelRatio * 0.82);
    } else if (rate < 24 && quality.blades > MIN_BLADES) {
      quality.blades = Math.floor(quality.blades * 0.6);
    }
  };
}
