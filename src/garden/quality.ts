/**
 * Lowers the resolution, then the amount of grass, if the frame rate is low.
 * A device that draws only a few pictures per second also loses the sway of
 * the plants and the mower, so that it stays responsive.
 */

export interface Quality {
  pixelRatio: number;
  blades: number;
  /** True: draw only after a change. */
  still?: boolean;
}

const FRAMES = 80;
const MIN_PIXEL_RATIO = 0.8;
const MIN_BLADES = 15_000;
/** A longer frame is a pause, not a slow picture. */
const PAUSE_SECONDS = 0.5;
/** This many frames in a row, each this long, mean that the device cannot animate. */
const CRAWL_FRAMES = 5;
const CRAWL_SECONDS = 0.25;
/** A frame longer than this is a pause in any case. */
const STOP_SECONDS = 1.5;

/** Returns a function that takes the time of each frame and changes `quality`. */
export function createQualityGovernor(quality: Quality): (seconds: number) => void {
  let time = 0;
  let frames = 0;
  let crawling = 0;
  return (seconds) => {
    if (seconds <= 0) return;
    crawling = seconds > CRAWL_SECONDS && seconds <= STOP_SECONDS ? crawling + 1 : 0;
    if (crawling >= CRAWL_FRAMES) quality.still = true;
    if (seconds > PAUSE_SECONDS) return;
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
