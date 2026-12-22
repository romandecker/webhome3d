import { describe, expect, it } from "vitest";
import type { Home } from "sweethome3dts/SweetHome3D";
import { readGardenData, writeGardenData } from "./gardenProperty.ts";

function fakeHome(): Home {
  const properties = new Map<string, string>();
  return {
    getProperty: (name: string) => properties.get(name) ?? null,
    setProperty: (name: string, value: string | null) => {
      if (value === null) properties.delete(name);
      else properties.set(name, value);
    },
    getWalls: () => [],
    getRooms: () => [{ getId: () => "room-1" }],
    getFurniture: () => [],
  } as unknown as Home;
}

describe("garden data property", () => {
  it("is absent in a plan without garden data", () => {
    expect(readGardenData(fakeHome())).toBeNull();
  });

  it("is written to and read from the plan", () => {
    const home = fakeHome();
    const data = { version: 1 as const, objects: { "room-1": { type: "bed" } } };

    writeGardenData(home, data);

    expect(home.getProperty("webhome3d.gardenData")).toBe(JSON.stringify(data));
    expect(readGardenData(home)).toEqual({ ok: true, data, warnings: [] });
  });

  it("is removed with null", () => {
    const home = fakeHome();
    writeGardenData(home, { version: 1 });
    writeGardenData(home, null);
    expect(readGardenData(home)).toBeNull();
  });
});
