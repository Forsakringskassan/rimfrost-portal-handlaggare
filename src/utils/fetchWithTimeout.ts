import { env } from "../config/env";

/** Thrown when the BFF has not answered within the time limit (PORT-NFR-01.2). */
export class TimeoutError extends Error {
  public constructor(timeoutMs: number) {
    super(`No answer from the BFF within ${timeoutMs} ms`);
    this.name = "TimeoutError";
  }
}

/** Shown to the handläggare when the BFF doesn't answer in time. */
export const TIMEOUT_MESSAGE = "Det tog för lång tid att få svar. Försök igen.";

/**
 * fetch + `read` (e.g. `response.json()`) that gives up after `timeoutMs`
 * (default `env.bffTimeoutMs`) and then throws {@link TimeoutError}. The limit
 * covers reading the body too, so a BFF that sends headers and then stalls
 * can't hang the caller. A caller's own `signal` still works: aborting it
 * rejects with the usual AbortError, so callers can tell "replaced by a newer
 * request" apart from "the BFF is hanging".
 */
export async function fetchWithTimeout<T>(
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
  timeoutMs: number = env.bffTimeoutMs,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const callerSignal = init.signal;
  const forwardAbort = (): void => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) {
    forwardAbort();
  } else {
    callerSignal?.addEventListener("abort", forwardAbort, { once: true });
  }

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return await read(response);
  } catch (err) {
    if (timedOut) {
      throw new TimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }
}
