import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const missing = (name = "my-car-tracking-DZPH5A8V.js") =>
  new TypeError(`Failed to fetch dynamically imported module: https://goldenluxuryauto.com/assets/${name}`);

async function freshModules() {
  vi.resetModules();
  return { recovery: await import("../chunkRecovery"), lazy: await import("../lazyWithRecovery") };
}

let replace: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
let stored: Map<string, string>;
beforeEach(() => {
  replace = vi.fn();
  stored = new Map();
  vi.stubGlobal("window", {
    sessionStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) },
    location: { href: "https://goldenluxuryauto.com/admin/operations?tab=day", origin: "https://goldenluxuryauto.com", replace },
  });
  fetchMock = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("recognising a missing page file", () => {
  it("matches each browser's wording and nothing else", async () => {
    const { recovery } = await freshModules();
    expect(recovery.isChunkLoadError(missing())).toBe(true);
    expect(recovery.isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(recovery.isChunkLoadError(new Error("error loading dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(recovery.isChunkLoadError(new Error("Unable to preload CSS for /assets/index-D4ZUWtV4.css"))).toBe(true);
    expect(recovery.isChunkLoadError(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(false);
  });

  it("finds the failed file's address, same site only", async () => {
    const { recovery } = await freshModules();
    const origin = "https://goldenluxuryauto.com";
    expect(recovery.chunkUrlsFromError(missing(), origin)).toEqual([`${origin}/assets/my-car-tracking-DZPH5A8V.js`]);
    expect(recovery.chunkUrlsFromError(new Error("Unable to preload CSS for /assets/index-D4ZUWtV4.css"), origin)).toEqual([`${origin}/assets/index-D4ZUWtV4.css`]);
    expect(recovery.chunkUrlsFromError(new Error("Failed to fetch dynamically imported module: https://evil.example/assets/a.js"), origin)).toEqual([]);
  });
});

describe("reloading onto the current release", () => {
  it("replaces the browser's remembered copy of the file, then reloads once", async () => {
    const { recovery } = await freshModules();
    expect(recovery.recoverFromStaleChunk(missing())).toBe(true);
    expect(recovery.isRecoveringFromStaleChunk()).toBe(true);
    // The same failure reported again (error screen + window handlers) starts nothing new.
    expect(recovery.recoverFromStaleChunk(missing())).toBe(true);
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://goldenluxuryauto.com/assets/my-car-tracking-DZPH5A8V.js");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "reload" });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(String(replace.mock.calls[0][0])).toMatch(/^https:\/\/goldenluxuryauto\.com\/admin\/operations\?tab=day&appRefresh=\d+$/);
  });

  it("still reloads when the file cannot be fetched again", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { recovery } = await freshModules();
    expect(recovery.recoverFromStaleChunk(missing())).toBe(true);
    await settle();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("leaves other errors alone", async () => {
    const { recovery } = await freshModules();
    expect(recovery.recoverFromStaleChunk(new Error("boom"))).toBe(false);
    await settle();
    expect(replace).not.toHaveBeenCalled();
  });

  it("stops after two reloads in a minute, and allows them again later", async () => {
    const { recovery } = await freshModules();
    const now = 1_000_000;
    expect(recovery.shouldAttemptChunkReload(now, [])).toEqual({ allowed: true, reloads: [now] });
    expect(recovery.shouldAttemptChunkReload(now, [now - 5_000])).toEqual({ allowed: true, reloads: [now - 5_000, now] });
    expect(recovery.shouldAttemptChunkReload(now, [now - 30_000, now - 5_000]).allowed).toBe(false);
    // Releases from earlier in the day no longer count.
    expect(recovery.shouldAttemptChunkReload(now, [now - 3_600_000, now - 61_000])).toEqual({ allowed: true, reloads: [now] });
  });

  it("shows the error when reloading has not helped", async () => {
    stored.set("gla:chunk-recovery-reloads", JSON.stringify([Date.now() - 2_000, Date.now() - 1_000]));
    const { recovery } = await freshModules();
    expect(recovery.recoverFromStaleChunk(missing())).toBe(false);
    expect(recovery.isRecoveringFromStaleChunk()).toBe(false);
    await settle();
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("loading a page file", () => {
  it("returns the page when it loads", async () => {
    const { lazy } = await freshModules();
    await expect(lazy.loadWithRecovery(async () => "page", 0)).resolves.toBe("page");
  });

  it("tries once more after a dropped connection", async () => {
    const { lazy } = await freshModules();
    const load = vi.fn().mockRejectedValueOnce(missing()).mockResolvedValueOnce("page");
    await expect(lazy.loadWithRecovery(load, 0)).resolves.toBe("page");
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps the loading state while the page reloads, instead of failing", async () => {
    const { lazy } = await freshModules();
    const load = vi.fn().mockRejectedValue(missing());
    const outcome = vi.fn();
    lazy.loadWithRecovery(load, 0).then(outcome, outcome);
    await settle(); await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(outcome).not.toHaveBeenCalled();
  });

  it("passes other errors through untouched", async () => {
    const { lazy } = await freshModules();
    const load = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(lazy.loadWithRecovery(load, 0)).rejects.toThrow("boom");
    expect(load).toHaveBeenCalledTimes(1);
  });
});
