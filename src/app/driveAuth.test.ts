import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { driveError } from "./driveTestResponses.ts";

const TOKEN_KEY = "webhome3d.driveToken.v1";
const ACCOUNT_KEY = "webhome3d.driveAccount.v1";
const EMAIL = "gardener@example.com";

type Config = Parameters<GoogleAccountsOauth2["initTokenClient"]>[0];

let stored: Map<string, string>;
let storageBroken: boolean;
let storageListeners: ((event: { key: string | null }) => void)[];
/** One entry per sign-in. */
let signIns: Config[];
let fetchStub: ReturnType<typeof vi.fn>;

function guard(): void {
  if (storageBroken) throw new Error("SecurityError");
}

function aboutResponse(): Response {
  return new Response(JSON.stringify({ user: { emailAddress: EMAIL } }));
}

/** A new module instance, like a new tab on the same storage. */
async function openTab(): Promise<typeof import("./driveAuth.ts")> {
  vi.resetModules();
  return import("./driveAuth.ts");
}

function storeToken(value: string, expiresAt = Date.now() + 1_000_000): void {
  stored.set(TOKEN_KEY, JSON.stringify({ value, expiresAt }));
}

beforeEach(() => {
  stored = new Map();
  storageBroken = false;
  storageListeners = [];
  signIns = [];
  fetchStub = vi.fn().mockImplementation(() => Promise.resolve(aboutResponse()));
  vi.stubGlobal("fetch", fetchStub);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (guard(), stored.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), void stored.set(key, value)),
    removeItem: (key: string) => (guard(), void stored.delete(key)),
  });
  vi.stubGlobal("addEventListener", (type: string, listener: (typeof storageListeners)[number]) => {
    if (type === "storage") storageListeners.push(listener);
  });
  vi.stubGlobal("window", {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (config: Config): GoogleTokenClient => ({
            requestAccessToken: () => {
              signIns.push(config);
              config.callback({ access_token: `token-${signIns.length}`, expires_in: 3600 });
            },
          }),
        },
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("stored token", () => {
  it("is used by a new tab without a sign-in", async () => {
    await (await openTab()).getAccessToken();

    expect(await (await openTab()).getAccessToken()).toBe("token-1");
    expect(signIns).toHaveLength(1);
  });

  it("is removed at its expiry, minus the safety margin", async () => {
    vi.useFakeTimers();
    const auth = await openTab();
    await auth.getAccessToken();

    vi.advanceTimersByTime(3_539_000);
    expect(auth.getCachedAccessToken()).toBe("token-1");
    vi.advanceTimersByTime(1_000);
    expect(auth.getCachedAccessToken()).toBeNull();
    expect(stored.has(TOKEN_KEY)).toBe(false);
  });

  it.each(["not json", "null", "42", '{"value":1,"expiresAt":"soon"}', '{"value":"x"}'])(
    "is removed when malformed: %s",
    async (raw) => {
      stored.set(TOKEN_KEY, raw);

      expect((await openTab()).getCachedAccessToken()).toBeNull();
      expect(stored.has(TOKEN_KEY)).toBe(false);
    },
  );

  it("does not break sign-in when storage throws", async () => {
    storageBroken = true;
    const auth = await openTab();

    expect(await auth.getAccessToken()).toBe("token-1");
    expect(await auth.getAccessToken()).toBe("token-1");
    expect(signIns).toHaveLength(1);
    auth.signOutOfDrive();
    await auth.getAccessToken();
    expect(signIns[1]?.prompt).toBe("select_account");
  });

  it("is read again when another tab signs in", async () => {
    const auth = await openTab();
    expect(auth.getCachedAccessToken()).toBeNull();
    storeToken("from-other-tab");

    expect(await auth.getAccessToken()).toBe("from-other-tab");
    expect(signIns).toHaveLength(0);
  });

  it("is dropped from memory when another tab removes it", async () => {
    const auth = await openTab();
    await auth.getAccessToken();
    stored.delete(TOKEN_KEY);
    storageListeners.at(-1)?.({ key: TOKEN_KEY });

    expect(auth.getCachedAccessToken()).toBeNull();
  });
});

describe("sign-in prompt", () => {
  it("skips the chooser, without a hint when no account is known", async () => {
    await (await openTab()).getAccessToken();

    expect(signIns[0]?.prompt).toBe("");
    expect(signIns[0]).not.toHaveProperty("login_hint");
  });

  it("remembers the address after a sign-in and sends it as the hint", async () => {
    await (await openTab()).getAccessToken();
    await vi.waitFor(() => expect(stored.get(ACCOUNT_KEY)).toBe(EMAIL));
    expect(fetchStub).toHaveBeenCalledWith(
      "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)",
      { headers: { Authorization: "Bearer token-1" } },
    );
    stored.delete(TOKEN_KEY);

    await (await openTab()).getAccessToken();
    expect(signIns[1]).toMatchObject({ prompt: "", login_hint: EMAIL });
  });

  it("does not wait for the address", async () => {
    fetchStub.mockReturnValue(new Promise(() => {}));

    expect(await (await openTab()).getAccessToken()).toBe("token-1");
  });

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["Drive refuses", () => Promise.resolve(driveError(403, "userRateLimitExceeded"))],
  ])("signs in silently without an address when %s", async (_name, answer) => {
    const log = vi.spyOn(console, "error");
    fetchStub.mockImplementation(answer);

    expect(await (await openTab()).getAccessToken()).toBe("token-1");
    await new Promise((resolve) => setTimeout(resolve));
    expect(stored.has(ACCOUNT_KEY)).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("sign-out", () => {
  it("has nothing to clear before a sign-in", async () => {
    expect((await openTab()).hasDriveSignIn()).toBe(false);
  });

  it("clears token and address, and shows the chooser once", async () => {
    const auth = await openTab();
    await auth.getAccessToken();
    await vi.waitFor(() => expect(stored.has(ACCOUNT_KEY)).toBe(true));
    expect(auth.hasDriveSignIn()).toBe(true);

    auth.signOutOfDrive();
    expect(auth.hasDriveSignIn()).toBe(false);
    expect(stored.has(TOKEN_KEY)).toBe(false);
    expect(stored.has(ACCOUNT_KEY)).toBe(false);
    expect(fetchStub).toHaveBeenCalledTimes(1); // No revoke.

    // Also after a reload.
    const reloaded = await openTab();
    await reloaded.getAccessToken();
    expect(signIns[1]?.prompt).toBe("select_account");
    expect(signIns[1]).not.toHaveProperty("login_hint");

    stored.delete(TOKEN_KEY);
    await (await openTab()).getAccessToken();
    expect(signIns[2]?.prompt).toBe("");
  });

  it("is not undone by an address that arrives late", async () => {
    let answer: (response: Response) => void = () => {};
    fetchStub.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    const auth = await openTab();
    await auth.getAccessToken();

    auth.signOutOfDrive();
    answer(aboutResponse());
    await new Promise((resolve) => setTimeout(resolve));

    expect(stored.has(ACCOUNT_KEY)).toBe(false);
  });
});

describe("driveFetch", () => {
  it("drops the token on a 401 and keeps the address", async () => {
    storeToken("old");
    stored.set(ACCOUNT_KEY, EMAIL);
    fetchStub.mockResolvedValue(driveError(401, "authError"));
    const auth = await openTab();

    await auth.driveFetch("https://www.googleapis.com/x", "old");

    expect(stored.has(TOKEN_KEY)).toBe(false);
    expect(auth.getCachedAccessToken()).toBeNull();
    expect(stored.get(ACCOUNT_KEY)).toBe(EMAIL);
    expect(signIns).toHaveLength(0); // Only the next tap signs in.
  });

  it("keeps the token on a 403", async () => {
    storeToken("old");
    fetchStub.mockResolvedValue(driveError(403, "insufficientFilePermissions"));
    const auth = await openTab();

    await auth.driveFetch("https://www.googleapis.com/x", "old");

    expect(auth.getCachedAccessToken()).toBe("old");
  });

  it("keeps the token that another tab just stored", async () => {
    storeToken("old");
    fetchStub.mockResolvedValue(driveError(401));
    const auth = await openTab();
    storeToken("from-other-tab"); // The storage event did not arrive yet.

    await auth.driveFetch("https://www.googleapis.com/x", "old");

    expect(await auth.getAccessToken()).toBe("from-other-tab");
    expect(signIns).toHaveLength(0);
  });

  it("keeps a newer token on a late 401 for an old one", async () => {
    storeToken("new");
    fetchStub.mockResolvedValue(driveError(401));
    const auth = await openTab();

    await auth.driveFetch("https://www.googleapis.com/x", "old");

    expect(auth.getCachedAccessToken()).toBe("new");
  });
});
