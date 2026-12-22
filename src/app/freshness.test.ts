import { afterEach, describe, expect, it, vi } from "vitest";
import { driveError } from "./driveTestResponses.ts";
import { checkFreshness } from "./freshness.ts";

const opened = { id: "f1", name: "House.sh3d", modifiedTime: "2026-01-01T00:00:00.000Z" };

function stubDrive(status: number, modifiedTime = opened.modifiedTime): void {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: status === 200,
      status,
      statusText: "",
      json: () => Promise.resolve({ ...opened, modifiedTime }),
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkFreshness", () => {
  it("reports current when Drive has the same modifiedTime, without a download", async () => {
    stubDrive(200);

    expect(await checkFreshness(opened, Promise.resolve("t"))).toBe("current");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reports newer when Drive has another modifiedTime", async () => {
    stubDrive(200, "2026-02-01T00:00:00.000Z");

    expect(await checkFreshness(opened, Promise.resolve("t"))).toBe("newer");
  });

  it("reports gone when the file is no longer on Drive", async () => {
    stubDrive(404);

    expect(await checkFreshness(opened, Promise.resolve("t"))).toBe("gone");
  });

  it("reports unknown, not gone, on a rate limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(driveError(403, "userRateLimitExceeded")),
    );

    expect(await checkFreshness(opened, Promise.resolve("t"))).toBe("unknown");
  });

  it("reports unknown when sign-in fails", async () => {
    expect(await checkFreshness(opened, Promise.reject(new Error("cancelled")))).toBe("unknown");
  });

  it("reports unknown when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    expect(await checkFreshness(opened, Promise.resolve("t"))).toBe("unknown");
  });
});
