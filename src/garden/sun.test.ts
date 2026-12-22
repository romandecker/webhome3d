import { describe, expect, it } from "vitest";
import { lightingFor, startHour, sunDirection, sunPosition, utcOffsetHours } from "./sun.ts";

const DEGREES = 180 / Math.PI;
// Vienna, 48.21 N 16.37 E.
const LATITUDE = 48.21 / DEGREES;
const LONGITUDE = 16.37 / DEGREES;

function at(month: number, hour: number, offset: number) {
  const sun = sunPosition(month, hour, LATITUDE, LONGITUDE, offset);
  return { elevation: sun.elevation * DEGREES, azimuth: sun.azimuth * DEGREES };
}

describe("sunPosition", () => {
  // Expected values from astronomy: the noon elevation is 90 - latitude +
  // declination, and the sun then stands in the south.
  it("is high in the south at noon in June", () => {
    const sun = at(6, 12 + 57 / 60, 2);

    expect(sun.elevation).toBeCloseTo(65.2, 0);
    expect(Math.abs(sun.azimuth - 180)).toBeLessThan(2);
  });

  it("is low in the south at noon in December", () => {
    const sun = at(12, 11 + 53 / 60, 1);

    expect(sun.elevation).toBeCloseTo(18.35, 0);
    expect(Math.abs(sun.azimuth - 180)).toBeLessThan(2);
  });

  it("stands at the horizon in the north-west on a June evening", () => {
    // Sunset in Vienna on 21 June is 20:58 CEST.
    const sun = at(6, 20 + 58 / 60, 2);

    expect(Math.abs(sun.elevation + 0.8)).toBeLessThan(1);
    expect(Math.abs(sun.azimuth - 307)).toBeLessThan(2);
  });

  it("is below the horizon at midnight", () => {
    expect(at(6, 0, 2).elevation).toBeLessThan(-15);
  });
});

describe("utcOffsetHours", () => {
  it("uses the summer time of the time zone of the plan", () => {
    const months = Array.from({ length: 12 }, (_, i) => utcOffsetHours("Europe/Vienna", i + 1, 2026, 0));

    expect(months).toEqual([1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 1, 1]);
    expect(utcOffsetHours("Australia/Sydney", 1, 2026, 0)).toBe(11);
    expect(utcOffsetHours("Asia/Kolkata", 6, 2026, 0)).toBe(5.5);
  });

  it("follows the longitude for a time zone that the browser does not know", () => {
    expect(utcOffsetHours("Nowhere/Town", 6, 2026, (31 * Math.PI) / 180)).toBe(2);
  });
});

describe("sunDirection", () => {
  it("turns with the north direction of the plan", () => {
    // Sun in the south. North is at the top of the plan, so south is +z.
    const [x, y, z] = sunDirection({ elevation: 0, azimuth: Math.PI }, 0);
    expect([x, y, z].map((v) => Math.round(v * 100) / 100 + 0)).toEqual([0, 0, 1]);
    // North a quarter turn clockwise, to the right. Then south is to the left.
    const turned = sunDirection({ elevation: 0, azimuth: Math.PI }, Math.PI / 2);
    expect(turned[0]).toBeCloseTo(-1);
    expect(turned[2]).toBeCloseTo(0);
  });
});

describe("lightingFor", () => {
  it("gives day light without stars at a high sun", () => {
    const day = lightingFor(40);

    expect(day.night).toBe(0);
    expect(day.stars).toBe(0);
    expect(day.moon).toBe(false);
  });

  it("gives night, stars and the moon below the horizon", () => {
    const night = lightingFor(-20);

    expect(night.night).toBe(1);
    expect(night.stars).toBe(1);
    expect(night.moon).toBe(true);
    expect(night.sunIntensity).toBeLessThan(lightingFor(40).sunIntensity);
  });

  it("switches the lights on at dusk", () => {
    const dusk = lightingFor(0).night;

    expect(dusk).toBeGreaterThan(0.2);
    expect(dusk).toBeLessThan(0.8);
  });
});

describe("startHour", () => {
  it("is 16:30 in summer", () => {
    expect(startHour(6, LATITUDE, LONGITUDE, 2)).toBe(16.5);
  });

  it("is earlier in winter, with the sun still up", () => {
    const hour = startHour(12, LATITUDE, LONGITUDE, 1);

    expect(hour).toBeLessThan(15);
    expect(at(12, hour, 1).elevation).toBeGreaterThanOrEqual(8);
  });

  it("is noon where the sun does not rise", () => {
    expect(startHour(12, 75 / DEGREES, LONGITUDE, 1)).toBe(12);
  });
});
