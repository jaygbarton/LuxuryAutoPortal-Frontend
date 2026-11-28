import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { isChunkLoadError, recoverFromStaleChunk } from "@/lib/chunkRecovery";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Loads a page file, and when the file cannot be fetched: tries once more (a
 * dropped connection), then reloads the page to pick up the current release.
 * While that reload is starting the promise stays pending, so the screen keeps
 * its loading state instead of flashing an error.
 */
export async function loadWithRecovery<T>(load: () => Promise<T>, retryAfterMs = 400): Promise<T> {
  try {
    return await load();
  } catch (first) {
    if (!isChunkLoadError(first)) throw first;
    await wait(retryAfterMs);
    try {
      return await load();
    } catch (second) {
      if (recoverFromStaleChunk(second)) return new Promise<T>(() => undefined);
      throw second;
    }
  }
}

/** `React.lazy` with the recovery above. */
export function lazyWithRecovery<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() => loadWithRecovery(load));
}
