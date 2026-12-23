// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Freshness } from "./freshness.ts";
import "./freshnessNotice.ts";

function mount() {
  const notice = document.createElement("freshness-notice");
  document.body.appendChild(notice);
  return notice;
}

function handlers(overrides: { dirty?: () => boolean } = {}) {
  const apply = vi.fn();
  return {
    apply,
    isDirty: overrides.dirty ?? (() => false),
    download: vi.fn(async () => apply),
    onGone: vi.fn(),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function click(notice: HTMLElement, selector: string): void {
  const button = notice.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`missing ${selector}`);
  button.click();
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("freshness notice", () => {
  it("shows that the plan is a cached copy while it checks", () => {
    const notice = mount();
    notice.watch(new Promise<Freshness>(() => {}), handlers());

    expect(notice.textContent).toContain("Checking for a newer version");
  });

  it("shows nothing when the copy is current", async () => {
    const notice = mount();
    notice.watch(Promise.resolve("current"), handlers());
    await settle();

    expect(notice.textContent?.trim()).toBe("");
  });

  it("says that it could not check", async () => {
    const notice = mount();
    notice.watch(Promise.resolve("unknown"), handlers());
    await settle();

    expect(notice.textContent).toContain("Could not check for a newer version");
  });

  it("offers a reload for a newer version and never reloads by itself", async () => {
    const notice = mount();
    const h = handlers();
    notice.watch(Promise.resolve("newer"), h);
    await settle();

    expect(notice.textContent).toContain("Newer version available");
    expect(h.download).not.toHaveBeenCalled();

    click(notice, ".reload");
    await settle();
    expect(h.apply).toHaveBeenCalledOnce();
  });

  it("warns before a reload discards unsaved edits", async () => {
    const notice = mount();
    const h = handlers({ dirty: () => true });
    notice.watch(Promise.resolve("newer"), h);
    await settle();

    click(notice, ".reload");
    await settle();
    expect(notice.textContent).toContain("discards your unsaved edits");
    expect(h.download).not.toHaveBeenCalled();

    click(notice, ".discard");
    await settle();
    expect(h.apply).toHaveBeenCalledOnce();
  });

  it("warns again if the user edits during the download", async () => {
    const notice = mount();
    let dirty = false;
    const h = handlers({ dirty: () => dirty });
    notice.watch(Promise.resolve("newer"), h);
    await settle();

    click(notice, ".reload");
    dirty = true;
    await settle();

    expect(h.apply).not.toHaveBeenCalled();
    expect(notice.textContent).toContain("discards your unsaved edits");
  });

  it("offers the reload again when the download fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const notice = mount();
    const h = handlers();
    h.download.mockRejectedValueOnce(new Error("offline"));
    notice.watch(Promise.resolve("newer"), h);
    await settle();

    click(notice, ".reload");
    await settle();

    expect(notice.textContent).toContain("offline");
    expect(notice.querySelector(".reload")).not.toBeNull();
  });

  it("reports a file that is gone from Drive", async () => {
    const notice = mount();
    const h = handlers();
    notice.watch(Promise.resolve("gone"), h);
    await settle();

    expect(h.onGone).toHaveBeenCalledOnce();
    expect(notice.textContent).toContain("no longer on Google Drive");
  });

  it("loads a newer version after a refresh without another tap", async () => {
    const notice = mount();
    const h = handlers();
    notice.refresh(Promise.resolve("newer"), h);
    await settle();

    expect(h.apply).toHaveBeenCalledOnce();
  });

  it("warns before a refresh discards unsaved edits", async () => {
    const notice = mount();
    const h = handlers({ dirty: () => true });
    notice.refresh(Promise.resolve("newer"), h);
    await settle();

    expect(notice.textContent).toContain("discards your unsaved edits");
    expect(h.download).not.toHaveBeenCalled();
  });

  it("says that the plan is current after a refresh, and then hides", async () => {
    vi.useFakeTimers();
    try {
      const notice = mount();
      const h = handlers();
      notice.refresh(Promise.resolve("current"), h);
      await vi.advanceTimersByTimeAsync(0);
      expect(notice.textContent).toContain("This is the latest version");
      expect(h.download).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(5000);
      expect(notice.textContent?.trim()).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a late result after the user left the plan", async () => {
    const notice = mount();
    const h = handlers();
    notice.watch(Promise.resolve("gone"), h);
    notice.remove();
    await settle();

    expect(h.onGone).not.toHaveBeenCalled();
  });

  it("ignores a late result after a dismiss, e.g. after a Save", async () => {
    const notice = mount();
    notice.watch(Promise.resolve("newer"), handlers());
    notice.dismiss();
    await settle();

    expect(notice.textContent?.trim()).toBe("");
  });
});
