import { afterEach, describe, expect, it, vi } from "vitest";
import { formRequest } from "./formRequest";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
/** The hosting's own error page: what arrives while the server behind it restarts. */
const page = (status: number) =>
  new Response("<html><body>Bad Gateway</body></html>", { status, headers: { "Content-Type": "text/html" } });

function serverAnswers(...replies: Array<Response | Error>) {
  const fetchMock = vi.fn();
  for (const reply of replies) {
    if (reply instanceof Error) fetchMock.mockRejectedValueOnce(reply);
    else fetchMock.mockResolvedValueOnce(reply);
  }
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const send = (options: { retry?: boolean } = {}) =>
  formRequest<{ id?: number }>("/api/x", { method: "POST" }, { fallback: "Failed to submit", retryDelayMs: 0, ...options });

afterEach(() => vi.unstubAllGlobals());

describe("formRequest", () => {
  it("returns the server's JSON answer", async () => {
    serverAnswers(json(201, { id: 7 }));
    await expect(send()).resolves.toEqual({ id: 7 });
  });

  it("gives the server's own reason when it refuses", async () => {
    serverAnswers(json(400, { error: "Select a car." }));
    await expect(send()).rejects.toThrow("Select a car.");
  });

  it("says the server was restarting, in plain words, when the reply is an error page", async () => {
    serverAnswers(page(502));
    const failure = await send().catch((error: Error) => error);
    expect((failure as Error).message).toBe(
      "The server was restarting and did not answer. Nothing on this form was lost: wait a minute, then try again.",
    );
    expect((failure as Error).message).not.toMatch(/pattern|JSON|Unexpected token/i);
  });

  it("sends a repeatable request once more and succeeds when the server is back", async () => {
    const fetchMock = serverAnswers(page(502), json(200, { id: 9 }));
    await expect(send({ retry: true })).resolves.toEqual({ id: 9 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends a repeatable request once more after a dropped connection", async () => {
    const fetchMock = serverAnswers(new TypeError("Load failed"), json(200, { id: 9 }));
    await expect(send({ retry: true })).resolves.toEqual({ id: 9 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops after the second attempt", async () => {
    const fetchMock = serverAnswers(page(503), page(503), json(200, { id: 9 }));
    await expect(send({ retry: true })).rejects.toThrow("The server was restarting");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never repeats a request that was not marked repeatable", async () => {
    const fetchMock = serverAnswers(page(504), json(200, { id: 9 }));
    await expect(send()).rejects.toThrow("The server was restarting");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not repeat a request the server refused with a reason", async () => {
    const fetchMock = serverAnswers(json(400, { error: "File too large (max 10MB)" }), json(200, { id: 9 }));
    await expect(send({ retry: true })).rejects.toThrow("File too large (max 10MB)");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("names a connection problem when the server cannot be reached", async () => {
    serverAnswers(new TypeError("Load failed"));
    await expect(send()).rejects.toThrow("We couldn't reach the server. Check your connection, then try again.");
  });

  it("names an oversized file when the hosting turns the upload away", async () => {
    serverAnswers(page(413));
    await expect(send()).rejects.toThrow("That file is too large to upload. Use a smaller photo or PDF.");
  });

  it("falls back to the caller's wording for any other unreadable reply", async () => {
    serverAnswers(page(500));
    await expect(send()).rejects.toThrow("Failed to submit");
  });
});
