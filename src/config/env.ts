// eslint-disable-next-line @typescript-eslint/no-explicit-any -- window.__PORTAL_HANDLAGGARE_ENV__ is injected at runtime via runtime-config.js and has no type definition
const runtimeEnv = (window as any).__PORTAL_HANDLAGGARE_ENV__ ?? {};

const DEFAULT_BFF_TIMEOUT_MS = 15_000;
// Upper bound well below setTimeout's 2^31-1 ms limit, which would fire immediately.
const MAX_BFF_TIMEOUT_MS = 120_000;

export function parseTimeoutMs(value: unknown): number {
  if (value === undefined || value === "") {
    return DEFAULT_BFF_TIMEOUT_MS;
  }
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) {
    console.warn(
      `Ignoring invalid BFF timeout "${String(value)}", using ${DEFAULT_BFF_TIMEOUT_MS} ms`,
    );
    return DEFAULT_BFF_TIMEOUT_MS;
  }
  if (ms > MAX_BFF_TIMEOUT_MS) {
    console.warn(
      `BFF timeout capped to ${MAX_BFF_TIMEOUT_MS} ms (requested ${ms} ms)`,
    );
    return MAX_BFF_TIMEOUT_MS;
  }
  return ms;
}

/**
 * Centralized environment configuration.
 *
 * In development (npm run dev): values come from VITE_* in .env via Vite.
 * In containers: RUNTIME_* values are set via a mounted runtime-config.js
 * (ConfigMap in OpenShift, volume mount in Docker) and take precedence.
 *
 * Namespaced (not window._env_): this app is loaded as a Module Federation
 * host, sharing one window with any remotes it loads, so a shared global
 * would let this app's config leak into — or be clobbered by — theirs.
 */
export const env = {
  bffUrl: runtimeEnv.RUNTIME_BFF_URL || import.meta.env.VITE_BFF_URL || "",
  /** How long search and "Hämta ny uppgift" wait for the BFF (PORT-NFR-01.2). */
  bffTimeoutMs: parseTimeoutMs(
    runtimeEnv.RUNTIME_BFF_TIMEOUT_MS || import.meta.env.VITE_BFF_TIMEOUT_MS,
  ),
};
