/**
 * Recovering when a page's script file cannot be loaded.
 *
 * Each page of the app is a separate file whose name changes with every
 * release. A tab opened before a release asks for the old name, the host
 * answers "not found", and the browser reports "Failed to fetch dynamically
 * imported module". Loading the page again picks up the new names.
 *
 * Two things made that visible instead of silent:
 *
 * 1. The host sent its "not found" answer with a one-year cache lifetime, so
 *    the browser remembered the failure. When a later release brought the
 *    same file name back (a revert restores the same names), the browser kept
 *    answering "not found" from memory and reloading could not fix it. Before
 *    reloading we now ask for the file again, bypassing and replacing the
 *    remembered answer.
 * 2. The error screen was drawn while the reload was starting, and the reload
 *    counter never reset, so after a few releases the error stayed up. The
 *    counter now covers a one-minute window, repeated reports of one failure
 *    are ignored, and callers are told a reload is under way so they can keep
 *    showing the loading state.
 */
const RELOADS_KEY = "gla:chunk-recovery-reloads";
export const MAX_RELOADS_PER_WINDOW = 2;
export const RELOAD_WINDOW_MS = 60_000;
const REFRESH_TIMEOUT_MS = 4_000;

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /loading chunk \d+ failed/i,
  /error loading dynamically imported module/i,
  /unable to preload css/i,
  /failed to load module script/i,
];

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : String((error as any)?.message || "");
}

export function isChunkLoadError(error: unknown): boolean {
  const message = messageOf(error);
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

/** Script and stylesheet addresses named in a load error, same site only. */
export function chunkUrlsFromError(error: unknown, origin: string): string[] {
  const found = new Set<string>();
  for (const match of messageOf(error).matchAll(/(https?:\/\/[^\s'"()]+|\/assets\/[^\s'"()]+)/g)) {
    try {
      const url = new URL(match[1].replace(/[.,;:]+$/, ""), origin);
      if (url.origin === origin && /\.(?:m?js|css)$/.test(url.pathname)) found.add(url.toString());
    } catch { /* not an address */ }
  }
  return [...found];
}

/** Whether another automatic reload is allowed, given the earlier ones in this tab. */
export function shouldAttemptChunkReload(now: number, earlier: number[]): { allowed: boolean; reloads: number[] } {
  const recent = earlier.filter((at) => Number.isFinite(at) && at <= now && now - at < RELOAD_WINDOW_MS);
  if (recent.length >= MAX_RELOADS_PER_WINDOW) return { allowed: false, reloads: recent };
  return { allowed: true, reloads: [...recent, now] };
}

let reloadInFlight = false;

/** True once this page has started reloading itself to pick up a new release. */
export function isRecoveringFromStaleChunk(): boolean {
  return reloadInFlight;
}

/** Asks the host for each file again, replacing whatever the browser remembered. */
async function refreshRememberedFiles(urls: string[]): Promise<void> {
  if (!urls.length || typeof fetch !== "function") return;
  const controller = typeof AbortController === "function" ? new AbortController() : undefined;
  const timer = setTimeout(() => controller?.abort(), REFRESH_TIMEOUT_MS);
  try {
    await Promise.all(urls.map((url) =>
      fetch(url, { cache: "reload", credentials: "same-origin", signal: controller?.signal }).catch(() => undefined)));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reloads the page once to pick up the current release.
 * Returns true when a reload is under way (the caller should keep showing its
 * loading state), false when the error is something else or reloading has
 * already been tried and did not help.
 */
export function recoverFromStaleChunk(error: unknown): boolean {
  if (typeof window === "undefined" || !isChunkLoadError(error)) return false;
  if (reloadInFlight) return true;

  const now = Date.now();
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(RELOADS_KEY) || "[]");
    const decision = shouldAttemptChunkReload(now, Array.isArray(stored) ? stored.map(Number) : []);
    if (!decision.allowed) return false;
    window.sessionStorage.setItem(RELOADS_KEY, JSON.stringify(decision.reloads));
  } catch {
    // Storage unavailable: still reload once for this page load.
  }
  reloadInFlight = true;

  const clearAppCaches = "caches" in window
    ? window.caches.keys().then((keys) => Promise.all(keys.map((key) => window.caches.delete(key)))).catch(() => undefined)
    : Promise.resolve();

  void Promise.all([refreshRememberedFiles(chunkUrlsFromError(error, window.location.origin)), clearAppCaches])
    .catch(() => undefined)
    .then(() => {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("appRefresh", String(now));
      window.location.replace(nextUrl.toString());
    });
  return true;
}

/** Removes the marker a recovery reload leaves in the address. */
function tidyAddressAfterRecovery(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("appRefresh")) return;
    url.searchParams.delete("appRefresh");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch { /* cosmetic only */ }
}

export function attachStaleChunkRecoveryHandler(): void {
  if (typeof window === "undefined") return;
  tidyAddressAfterRecovery();

  // Vite reports a failed page file here before the import itself rejects.
  window.addEventListener("vite:preloadError", (event) => {
    if (recoverFromStaleChunk((event as any).payload)) event.preventDefault();
  });

  window.addEventListener("unhandledrejection", (event) => {
    if (recoverFromStaleChunk(event.reason)) event.preventDefault();
  });

  window.addEventListener("error", (event) => {
    if (recoverFromStaleChunk(event.error || event.message)) event.preventDefault();
  });
}
