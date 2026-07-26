import { describe, expect, it } from "vitest";
import type {
  BackgroundImage,
  Home,
  Level,
} from "sweethome3dts/SweetHome3D";
import {
  selectBackgroundImageToPaint,
  type BackgroundImageDisplaySettings,
} from "./backgroundImageSettings.js";

function mockBackgroundImage(id: string): BackgroundImage {
  return { id } as unknown as BackgroundImage;
}

function mockLevel(overrides: Partial<Level> = {}): Level {
  return {
    getElevation: () => 0,
    getElevationIndex: () => 0,
    isViewable: () => true,
    getBackgroundImage: () => null,
    ...overrides,
  } as Level;
}

function mockHome(overrides: Partial<Home> = {}): Home {
  return {
    getLevels: () => [],
    getBackgroundImage: () => null,
    ...overrides,
  } as unknown as Home;
}

const VISIBLE: BackgroundImageDisplaySettings = { visible: true, opacity: 0.7 };
const HIDDEN: BackgroundImageDisplaySettings = { visible: false, opacity: 0.7 };

describe("selectBackgroundImageToPaint", () => {
  it("returns null when the setting is off, even if a background image exists", () => {
    const home = mockHome({ getBackgroundImage: () => mockBackgroundImage("home") });

    expect(selectBackgroundImageToPaint(home, null, HIDDEN)).toBeNull();
  });

  it("returns the home-level background image when there is no level or no matching level image", () => {
    const homeImage = mockBackgroundImage("home");
    const home = mockHome({ getBackgroundImage: () => homeImage });

    expect(selectBackgroundImageToPaint(home, null, VISIBLE)).toBe(homeImage);
  });

  it("prefers a matching level's own background image over the home's", () => {
    const homeImage = mockBackgroundImage("home");
    const levelImage = mockBackgroundImage("level");
    const level = mockLevel({
      getElevation: () => 250,
      getElevationIndex: () => 1,
      getBackgroundImage: () => levelImage,
    });
    const home = mockHome({
      getLevels: () => [level],
      getBackgroundImage: () => homeImage,
    });

    const result = selectBackgroundImageToPaint(
      home,
      mockLevel({ getElevation: () => 250, getElevationIndex: () => 1 }),
      VISIBLE,
    );

    expect(result).toBe(levelImage);
  });

  it("ignores a level whose own elevation doesn't match the queried level", () => {
    const levelImage = mockBackgroundImage("level");
    const homeImage = mockBackgroundImage("home");
    const level = mockLevel({
      getElevation: () => 500, // different floor
      getElevationIndex: () => 2,
      getBackgroundImage: () => levelImage,
    });
    const home = mockHome({
      getLevels: () => [level],
      getBackgroundImage: () => homeImage,
    });

    const result = selectBackgroundImageToPaint(
      home,
      mockLevel({ getElevation: () => 250, getElevationIndex: () => 1 }),
      VISIBLE,
    );

    expect(result).toBe(homeImage);
  });

  it("ignores a non-viewable level even if its elevation matches", () => {
    const levelImage = mockBackgroundImage("level");
    const homeImage = mockBackgroundImage("home");
    const level = mockLevel({
      getElevation: () => 250,
      getElevationIndex: () => 1,
      isViewable: () => false,
      getBackgroundImage: () => levelImage,
    });
    const home = mockHome({
      getLevels: () => [level],
      getBackgroundImage: () => homeImage,
    });

    const result = selectBackgroundImageToPaint(
      home,
      mockLevel({ getElevation: () => 250, getElevationIndex: () => 1 }),
      VISIBLE,
    );

    expect(result).toBe(homeImage);
  });

  it("returns null when neither the matched level nor the home has a background image", () => {
    const home = mockHome();

    expect(selectBackgroundImageToPaint(home, mockLevel(), VISIBLE)).toBeNull();
  });

  it("ignores the model's own visibility — the caller's setting is authoritative", () => {
    // No isVisible() call anywhere in the mocks above would even be
    // meaningful here: selectBackgroundImageToPaint never calls it. This
    // test documents that intentional omission.
    const homeImage = mockBackgroundImage("home");
    const home = mockHome({ getBackgroundImage: () => homeImage });

    expect(selectBackgroundImageToPaint(home, null, VISIBLE)).toBe(homeImage);
  });
});
