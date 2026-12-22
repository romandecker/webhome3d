/**
 * Where the sun stands, and what light that gives. Pure maths, after the
 * original viewer (see docs/garden-view.md, "Sun and time").
 */

export interface SunPosition {
  /** Radians above the horizon. */
  elevation: number;
  /** Radians, clockwise from north. */
  azimuth: number;
}

const RAD = Math.PI / 180;

/**
 * The sun at about the 21st of the month. `hour` is local clock time.
 * `latitude` and `longitude` are in radians, as in the compass of a plan.
 */
export function sunPosition(
  month: number,
  hour: number,
  latitude: number,
  longitude: number,
  utcOffset: number,
): SunPosition {
  const day = (month - 1) * 30.44 + 21;
  const b = (((day - 81) * 360) / 365) * RAD;
  // Equation of time in minutes, and declination of the sun.
  const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const declination = 23.45 * Math.sin(b) * RAD;
  const solarTime = hour - utcOffset + longitude / RAD / 15 + equation / 60;
  const angle = (solarTime - 12) * 15 * RAD;
  const elevation = Math.asin(
    Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(angle),
  );
  const azimuth =
    Math.atan2(Math.sin(angle), Math.cos(angle) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude)) +
    Math.PI;
  return { elevation, azimuth };
}

/**
 * Hours ahead of UTC on the 21st of the month, with summer time. A time zone
 * that the browser does not know gives the zone of the longitude.
 */
export function utcOffsetHours(timeZone: string, month: number, year: number, longitude: number): number {
  const instant = new Date(Date.UTC(year, month - 1, 21, 12));
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    }).formatToParts(instant);
    const value = (type: string): number => Number(parts.find((part) => part.type === type)!.value);
    return (value("day") - 21) * 24 + value("hour") - 12 + value("minute") / 60;
  } catch {
    return Math.round(longitude / RAD / 15);
  }
}

/** The time at start, as in the original viewer. */
const USUAL_START_HOUR = 16.5;
/** The view starts with the sun at least this high, so that it does not open in the dark. */
const START_ELEVATION = 8 * RAD;

/** The time at start: 16:30, or the last half hour before it with enough daylight, but not before noon. */
export function startHour(month: number, latitude: number, longitude: number, utcOffset: number): number {
  let hour = USUAL_START_HOUR;
  while (hour > 12 && sunPosition(month, hour, latitude, longitude, utcOffset).elevation < START_ELEVATION) hour -= 0.5;
  return hour;
}

/** A unit vector towards the sun in the scene: x right, y up, z down the plan. */
export function sunDirection({ elevation, azimuth }: SunPosition, northDirection: number): [number, number, number] {
  const a = azimuth + northDirection;
  const flat = Math.cos(elevation);
  return [Math.sin(a) * flat, Math.sin(elevation), -Math.cos(a) * flat];
}

export interface Lighting {
  /** 0 by day, 1 at night. Garden lamps follow this value. */
  night: number;
  /** 0 to 1. */
  day: number;
  /** Below the horizon, a faint moon gives the direct light. */
  moon: boolean;
  sunIntensity: number;
  /** 0 is the colour of a low sun, 1 of a high sun. */
  sunWarmth: number;
  skyIntensity: number;
  stars: number;
  nightSky: number;
  exposure: number;
}

function smooth(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** The light for a sun `degrees` above the horizon. */
export function lightingFor(degrees: number): Lighting {
  const day = smooth(-5, 9, degrees);
  const moon = degrees < -2;
  return {
    night: 1 - smooth(-4, 4, degrees),
    day,
    moon,
    sunIntensity: moon ? 0.5 : 4.2 * smooth(-1.5, 12, degrees),
    sunWarmth: moon ? 0 : smooth(0, 28, degrees),
    skyIntensity: 0.55 + 1.6 * day,
    stars: 1 - smooth(-12, -3, degrees),
    nightSky: 1 - smooth(-9, -1, degrees),
    exposure: degrees < -3 ? 0.8 : 0.5,
  };
}
