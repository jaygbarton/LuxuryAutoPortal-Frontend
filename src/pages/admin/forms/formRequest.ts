/** Statuses the hosting in front of the server answers with while the server restarts or is too busy to reply. */
const SERVER_AWAY = new Set([502, 503, 504]);

export interface FormRequestOptions {
  /** What to say when the server refuses without giving a reason. */
  fallback: string;
  /**
   * Send the request once more when the server could not be reached or was restarting.
   * Only for requests the server treats the same however many times they arrive.
   */
  retry?: boolean;
  /** How long to wait before that second attempt. */
  retryDelayMs?: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends one request for a staff form and returns the JSON the server answered with.
 *
 * Throws an Error whose message is fit to show the person filling in the form: the server's own
 * reason when it gave one, otherwise a plain account of what happened. A reply that is not JSON
 * (the hosting's own error page while the server restarts) never reaches the caller as a parse
 * error, which Safari words as "The string did not match the expected pattern."
 */
export async function formRequest<T>(
  url: string,
  init: RequestInit,
  { fallback, retry = false, retryDelayMs = 2500 }: FormRequestOptions,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const mayRetry = retry && attempt === 1;
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch {
      if (mayRetry) { await wait(retryDelayMs); continue; }
      throw new Error("We couldn't reach the server. Check your connection, then try again.");
    }
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data as T;
    if (typeof data?.error === "string" && data.error) throw new Error(data.error);
    if (SERVER_AWAY.has(response.status)) {
      if (mayRetry) { await wait(retryDelayMs); continue; }
      throw new Error("The server was restarting and did not answer. Nothing on this form was lost: wait a minute, then try again.");
    }
    if (response.status === 413) throw new Error("That file is too large to upload. Use a smaller photo or PDF.");
    throw new Error(fallback);
  }
}
