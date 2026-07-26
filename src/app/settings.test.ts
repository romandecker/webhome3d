import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "./settings.js";
import type { AppSettings } from "./settings.js";

/** Minimal in-memory Storage fake — keeps these tests DOM-free (vitest runs under Node). */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("loadSettings", () => {
  it("returns defaults when nothing is stored", () => {
    expect(loadSettings(fakeStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it("returns defaults for malformed JSON", () => {
    const storage = fakeStorage({ "webhome3d.settings.v1": "{not json" });

    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it("round-trips a saved imperial setting", () => {
    const storage = fakeStorage();
    const settings: AppSettings = {
      unit: "imperial",
      showBackgroundImage: true,
      backgroundImageOpacity: 0.4,
    };

    saveSettings(settings, storage);

    expect(loadSettings(storage)).toEqual(settings);
  });

  it("falls back to metric for an unrecognized unit value", () => {
    const storage = fakeStorage({
      "webhome3d.settings.v1": JSON.stringify({ unit: "furlongs" }),
    });

    expect(loadSettings(storage).unit).toBe("metric");
  });

  it("clamps an out-of-range opacity", () => {
    const storage = fakeStorage({
      "webhome3d.settings.v1": JSON.stringify({ backgroundImageOpacity: 5 }),
    });

    expect(loadSettings(storage).backgroundImageOpacity).toBe(1);
  });

  it("falls back to the default opacity for a non-numeric value", () => {
    const storage = fakeStorage({
      "webhome3d.settings.v1": JSON.stringify({
        backgroundImageOpacity: "high",
      }),
    });

    expect(loadSettings(storage).backgroundImageOpacity).toBe(
      DEFAULT_SETTINGS.backgroundImageOpacity,
    );
  });

  it("defaults showBackgroundImage to false for a non-boolean value", () => {
    const storage = fakeStorage({
      "webhome3d.settings.v1": JSON.stringify({ showBackgroundImage: "yes" }),
    });

    expect(loadSettings(storage).showBackgroundImage).toBe(false);
  });
});
