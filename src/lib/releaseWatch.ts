/**
 * Moving an open tab onto a new release at a natural moment.
 *
 * The page a tab loaded stays in memory until the tab is reloaded, so a tab
 * left open keeps running the release it started with. Every few minutes (and
 * when the tab is looked at again) this checks whether a newer release is
 * live. If so, the next move to a different page is done as a normal page load
 * instead of an in-place switch, which brings in the new release. Nothing is
 * reloaded while someone is in the middle of a page.
 *
 * Only between staff screens. Customer flows (booking, checkout, sign-up) can
 * carry what was entered from one page to the next in memory, and a full load
 * between their steps would lose it; they keep running on the release they
 * started with, whose page files stay available (scripts/keep-previous-builds.mjs).
 */
const CHECK_EVERY_MS = 5 * 60_000;
const MIN_GAP_MS = 60_000;
const HARD_NAVIGATION_KEY = "gla:release-navigation";
const HARD_NAVIGATION_GAP_MS = 2 * 60_000;
const RELEASE_ID = /^index-[A-Za-z0-9_-]+\.js$/;
const STAFF_SCREEN = /^\/(?:admin|staff)(?:\/|$)/;

/** The release this page was loaded from: the entry script's file name. */
export function releaseOfDocument(scriptSources: string[]): string | null {
  for (const source of scriptSources) {
    const name = source.split("?")[0].split("/").pop() || "";
    if (RELEASE_ID.test(name)) return name;
  }
  return null;
}

/** The release id in the site's version file, or null when it is not one. */
export function releaseFromVersionFile(body: unknown): string | null {
  const release = (body as any)?.release;
  return typeof release === "string" && RELEASE_ID.test(release) ? release : null;
}

/**
 * Whether an in-place move to `target` should be a full page load instead:
 * only from one staff screen to a different one, with no state handed along,
 * and not twice in quick succession.
 */
export function shouldLoadFreshPage(input: {
  newerRelease: boolean; current: string; target: string | URL | null | undefined; state: unknown; now: number; lastHardNavigation: number;
}): string | null {
  if (!input.newerRelease || input.target == null || (input.state !== null && input.state !== undefined)) return null;
  let from: URL, to: URL;
  try { from = new URL(input.current); to = new URL(String(input.target), from); } catch { return null; }
  if (to.origin !== from.origin || to.pathname === from.pathname) return null;
  if (!STAFF_SCREEN.test(from.pathname) || !STAFF_SCREEN.test(to.pathname)) return null;
  if (input.now - input.lastHardNavigation < HARD_NAVIGATION_GAP_MS) return null;
  return to.toString();
}

let started = false;

export function startReleaseWatch(): void {
  if (started || typeof window === "undefined" || typeof document === "undefined" || !import.meta.env.PROD) return;
  const current = releaseOfDocument(Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')).map((s) => s.src));
  if (!current) return;
  started = true;

  let newerRelease = false;
  let lastCheck = Date.now();
  const check = async () => {
    if (newerRelease || document.visibilityState !== "visible" || Date.now() - lastCheck < MIN_GAP_MS) return;
    lastCheck = Date.now();
    try {
      const response = await fetch(`/version.json?t=${lastCheck}`, { cache: "no-store", credentials: "omit" });
      if (!response.ok) return;
      const live = releaseFromVersionFile(await response.json());
      if (live && live !== current) newerRelease = true;
    } catch { /* offline or not a version file: try again later */ }
  };
  window.setInterval(check, CHECK_EVERY_MS);
  document.addEventListener("visibilitychange", check);

  const pushState = window.history.pushState;
  window.history.pushState = function pushStateOnCurrentRelease(this: History, state: unknown, unused: string, url?: string | URL | null) {
    try {
      const fresh = shouldLoadFreshPage({
        newerRelease, current: window.location.href, target: url, state, now: Date.now(),
        lastHardNavigation: Number(window.sessionStorage.getItem(HARD_NAVIGATION_KEY) || "0"),
      });
      if (fresh) {
        window.sessionStorage.setItem(HARD_NAVIGATION_KEY, String(Date.now()));
        window.location.assign(fresh);
        return;
      }
    } catch { /* fall through to the normal in-place move */ }
    return pushState.call(this, state, unused, url);
  } as History["pushState"];
}
