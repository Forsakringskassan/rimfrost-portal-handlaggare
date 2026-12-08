import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimeoutError, fetchWithTimeout } from "../fetchWithTimeout";

const readJson = (response: Response): Promise<unknown> => response.json();

/** Rejects like the browser does when the signal is (or gets) aborted. */
function rejectOnAbort(
  signal: AbortSignal | null | undefined,
  reject: (reason: unknown) => void,
): void {
  const abortError = new DOMException(
    "The operation was aborted.",
    "AbortError",
  );
  if (signal?.aborted) {
    reject(abortError);
    return;
  }
  signal?.addEventListener("abort", () => reject(abortError));
}

/** A fetch that never answers. */
function hangingFetch() {
  const fetchMock = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        rejectOnAbort(init.signal, reject),
      ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** A fetch whose headers arrive but whose body never finishes. */
function stallingBodyFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: RequestInit) =>
      Promise.resolve({
        ok: true,
        json: () =>
          new Promise((_resolve, reject) => rejectOnAbort(init.signal, reject)),
      }),
    ),
  );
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
    const response = { ok: true, json: () => Promise.resolve({ a: 1 }) };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    await expect(fetchWithTimeout("/x", {}, readJson, 1000)).resolves.toEqual({
      a: 1,
    });
  });

  it("throws TimeoutError when the BFF doesn't answer in time", async () => {
    hangingFetch();

    const result = fetchWithTimeout("/x", {}, readJson, 1000);
    const assertion = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("does not time out before the limit", async () => {
    hangingFetch();
    const settled = vi.fn();
    const pending = fetchWithTimeout("/x", {}, readJson, 1000).then(
      settled,
      settled,
    );

    await vi.advanceTimersByTimeAsync(999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
  });

  it("passes the caller's abort through as an AbortError, not a timeout", async () => {
    hangingFetch();
    const caller = new AbortController();

    const result = fetchWithTimeout(
      "/x",
      { signal: caller.signal },
      readJson,
      1000,
    );
    caller.abort();

    await expect(result).rejects.toHaveProperty("name", "AbortError");
    await expect(result).rejects.not.toBeInstanceOf(TimeoutError);
  });

  it("uses 15 s by default", async () => {
    hangingFetch();
    const failed = vi.fn();
    const pending = fetchWithTimeout("/x", {}, readJson).catch(failed);

    await vi.advanceTimersByTimeAsync(14_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(failed).toHaveBeenCalledWith(expect.any(TimeoutError));
  });

  it("times out while the body is still being read", async () => {
    stallingBodyFetch();

    const result = fetchWithTimeout("/x", {}, readJson, 1000);
    const assertion = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
  });

  it("rejects with AbortError, not a timeout, when the caller's signal is already aborted", async () => {
    hangingFetch();
    const caller = new AbortController();
    caller.abort();

    const result = fetchWithTimeout(
      "/x",
      { signal: caller.signal },
      readJson,
      1000,
    );

    await expect(result).rejects.toHaveProperty("name", "AbortError");
  });

  it("stops listening to the caller's signal when done", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ json: () => Promise.resolve({}) }),
    );
    const caller = new AbortController();
    const remove = vi.spyOn(caller.signal, "removeEventListener");

    await fetchWithTimeout("/x", { signal: caller.signal }, readJson, 1000);

    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
});
