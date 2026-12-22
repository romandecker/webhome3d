/** The way of the robot mower: straight on, and a turn at the edge of the lawn. */

export interface Mower {
  /** Plan units, cm. */
  x: number;
  y: number;
  /** Radians. 0 drives down the plan. */
  heading: number;
}

const CM_PER_SECOND = 35;

export function stepMower(
  mower: Mower,
  seconds: number,
  isLawn: (x: number, y: number) => boolean,
  random: () => number,
): Mower {
  const x = mower.x + Math.sin(mower.heading) * CM_PER_SECOND * seconds;
  const y = mower.y + Math.cos(mower.heading) * CM_PER_SECOND * seconds;
  return isLawn(x, y)
    ? { x, y, heading: mower.heading }
    : { ...mower, heading: mower.heading + 1.9 + random() };
}
