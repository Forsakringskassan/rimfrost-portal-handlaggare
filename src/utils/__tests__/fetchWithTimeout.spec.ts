import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimeoutError, fetchWithTimeout } from "../fetchWithTimeout";

/** A fetch that never answers, but rejects like the browser when aborted. */
function hangingFetch() {
  const fetchMock = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted.", "AbortError")),
        );
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchWithTimeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns the response when the BFF answers in time", async () => {
    const response = { ok: true } as Response;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    await expect(fetchWithTimeout("/x", {}, 1000)).resolves.toBe(response);
  });

  it("throws TimeoutError when the BFF doesn't answer in time", async () => {
    hangingFetch();

    const result = fetchWithTimeout("/x", {}, 1000);
    const assertion = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("does not time out before the limit", async () => {
    hangingFetch();
    const settled = vi.fn();
    const pending = fetchWithTimeout("/x", {}, 1000).then(settled, settled);

    await vi.advanceTimersByTimeAsync(999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
  });

  it("passes the caller's abort through as an AbortError, not a timeout", async () => {
    hangingFetch();
    const caller = new AbortController();

    const result = fetchWithTimeout("/x", { signal: caller.signal }, 1000);
    caller.abort();

    await expect(result).rejects.toHaveProperty("name", "AbortError");
    await expect(result).rejects.not.toBeInstanceOf(TimeoutError);
  });

  it("uses 15 s by default", async () => {
    hangingFetch();
    const failed = vi.fn();
    const pending = fetchWithTimeout("/x").catch(failed);

    await vi.advanceTimersByTimeAsync(14_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(failed).toHaveBeenCalledWith(expect.any(TimeoutError));
  });
});
