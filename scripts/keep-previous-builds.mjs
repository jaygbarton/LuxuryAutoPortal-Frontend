#!/usr/bin/env node
/**
 * Keeps the page files of the last few releases inside each new release.
 *
 * Every page of the app is a separate file whose name changes with each
 * release, and the host serves only the newest release's files. A tab opened
 * before a release therefore asked for files that no longer existed and broke
 * with "Failed to fetch dynamically imported module" until it was reloaded.
 * On a day with several releases that interrupted people repeatedly.
 *
 * After the build, this copies the previous releases' page files from the live
 * site into the new build, so tabs that are a few releases old keep working
 * until they are next loaded. It also writes:
 *   - release-files.json: the releases kept and their files (read by the next build);
 *   - version.json: this release's id (read by open tabs to notice a new release).
 *
 * It can only add files. Any failure (site unreachable, a file missing) is
 * skipped, and the build never fails because of it.
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const DIST = path.resolve(process.env.BUILD_OUTPUT_DIR || "dist");
const ASSETS = path.join(DIST, "assets");
const SITE = (process.env.PREVIOUS_BUILD_ORIGIN || "https://goldenluxuryauto.com").replace(/\/+$/, "");
const MANIFEST = "release-files.json";
const MAX_RELEASES = 6;
const MAX_AGE_MS = 4 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 60 * 1024 * 1024;
const CONCURRENCY = 12;
const SAFE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*\.(?:js|css|woff2?|ttf|png|jpe?g|webp|svg|gif|mp4|webm|wasm|json)$/;

const fetchWithTimeout = async (url, ms) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(url, { signal: controller.signal, cache: "no-store", redirect: "follow" }); }
  finally { clearTimeout(timer); }
};

/** The releases the live site still carries, newest first. Empty when unknown. */
async function previousReleases(currentId, now) {
  try {
    const response = await fetchWithTimeout(`${SITE}/${MANIFEST}?t=${now}`, 8000);
    if (!response.ok) return [];
    const body = JSON.parse(await response.text());
    if (!Array.isArray(body?.releases)) return [];
    return body.releases
      .filter((release) => release && typeof release.id === "string" && release.id !== currentId && Array.isArray(release.files))
      .filter((release) => Number.isFinite(Date.parse(release.at)) && now - Date.parse(release.at) <= MAX_AGE_MS)
      .slice(0, MAX_RELEASES - 1)
      .map((release) => ({ id: release.id, at: release.at, files: release.files.filter((name) => typeof name === "string" && SAFE_NAME.test(name)) }));
  } catch {
    return [];
  }
}

/** Downloads one file from the live site into the build. Returns its size, or 0 when skipped. */
async function carryOver(name) {
  try {
    const response = await fetchWithTimeout(`${SITE}/assets/${name}`, 15000);
    const type = response.headers.get("content-type") || "";
    // A missing file can come back as the app's HTML page; never save that as a script.
    if (!response.ok || /text\/html/i.test(type)) return 0;
    if (name.endsWith(".js") && !/javascript/i.test(type)) return 0;
    if (name.endsWith(".css") && !/css/i.test(type)) return 0;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length) return 0;
    await writeFile(path.join(ASSETS, name), bytes, { flag: "wx" });
    return bytes.length;
  } catch {
    return 0;
  }
}

async function main() {
  const now = Date.now();
  const current = (await readdir(ASSETS)).filter((name) => SAFE_NAME.test(name)).sort();
  const html = await readFile(path.join(DIST, "index.html"), "utf8");
  const id = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/)?.[1];
  if (!id) throw new Error("the build's entry file was not found in index.html");
  await writeFile(path.join(DIST, "version.json"), `${JSON.stringify({ release: id })}\n`);

  const releases = [{ id, at: new Date(now).toISOString(), files: current }];
  const onLiveSiteBuild = process.env.VERCEL_ENV === "production" || process.env.KEEP_PREVIOUS_BUILDS === "1";
  let carried = 0, bytes = 0;
  if (onLiveSiteBuild) {
    const present = new Set(current);
    for (const release of await previousReleases(id, now)) {
      const wanted = release.files.filter((name) => !present.has(name));
      const kept = release.files.filter((name) => present.has(name));
      for (let i = 0; i < wanted.length && bytes < MAX_BYTES; i += CONCURRENCY) {
        const batch = wanted.slice(i, i + CONCURRENCY);
        const sizes = await Promise.all(batch.map(carryOver));
        sizes.forEach((size, index) => {
          if (!size) return;
          present.add(batch[index]); kept.push(batch[index]); carried++; bytes += size;
        });
      }
      if (kept.length) releases.push({ id: release.id, at: release.at, files: kept.sort() });
      if (bytes >= MAX_BYTES) break;
    }
  }
  await writeFile(path.join(DIST, MANIFEST), `${JSON.stringify({ releases })}\n`);
  console.log(`[keep-previous-builds] release ${id}: kept ${carried} files (${(bytes / 1048576).toFixed(1)} MB) from ${releases.length - 1} earlier release(s)`);
}

main().catch((error) => {
  console.warn(`[keep-previous-builds] skipped: ${error?.message || error}`);
});
