import { describe, expect, it } from "vitest";
import { formatBuildInfo } from "./buildInfo.ts";

describe("formatBuildInfo", () => {
  it("combines the sha and a minute-precision timestamp", () => {
    expect(
      formatBuildInfo({ sha: "a1b2c3d", builtAt: "2026-07-29T20:49:12.345Z" }),
    ).toBe("a1b2c3d · 2026-07-29 20:49");
  });

  it("passes through a non-ISO fallback timestamp unchanged past 16 chars", () => {
    expect(formatBuildInfo({ sha: "unknown", builtAt: "unknown" })).toBe("unknown · unknown");
  });
});
