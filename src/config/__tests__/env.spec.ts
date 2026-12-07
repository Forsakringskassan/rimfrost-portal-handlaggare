import { afterEach, describe, expect, it, vi } from "vitest";
import { parseTimeoutMs } from "../env";

describe("parseTimeoutMs (PORT-NFR-01.2)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses 15 s when no value is set", () => {
    expect(parseTimeoutMs(undefined)).toBe(15_000);
    expect(parseTimeoutMs("")).toBe(15_000);
  });

  it("uses a valid value as it is, without warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(vi.fn());
    expect(parseTimeoutMs("30000")).toBe(30_000);
    expect(parseTimeoutMs("120000")).toBe(120_000);
    expect(warn).not.toHaveBeenCalled();
  });

  it("falls back to 15 s with a warning for an invalid value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(vi.fn());
    expect(parseTimeoutMs("abc")).toBe(15_000);
    expect(parseTimeoutMs("-5")).toBe(15_000);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("caps a too large value to 120 s with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(vi.fn());
    expect(parseTimeoutMs("600000")).toBe(120_000);
    expect(warn).toHaveBeenCalledWith(
      "BFF timeout capped to 120000 ms (requested 600000 ms)",
    );
  });
});
