import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadPlan } from "./drivePlans.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("downloadPlan", () => {
  it("reads modifiedTime before the bytes, so it is never newer than the bytes", async () => {
    let version = 1;
    vi.stubGlobal("fetch", async (url: string) => {
      const isDownload = url.includes("alt=media");
      const body = isDownload ? new Blob([`v${version}`]) : null;
      const metadata = { id: "f1", name: "a.sh3d", modifiedTime: `t${version}` };
      version++; // the file changes on Drive between the two requests
      return {
        ok: true,
        status: 200,
        blob: async () => body,
        json: async () => metadata,
      };
    });

    const { blob, metadata } = await downloadPlan("f1", "token");

    expect(metadata.modifiedTime).toBe("t1");
    expect(await blob.text()).toBe("v2");
  });
});
