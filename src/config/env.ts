// eslint-disable-next-line @typescript-eslint/no-explicit-any -- window.__PORTAL_HANDLAGGARE_ENV__ is injected at runtime via runtime-config.js and has no type definition
const runtimeEnv = (window as any).__PORTAL_HANDLAGGARE_ENV__ ?? {};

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
const DEFAULT_BFF_TIMEOUT_MS = 15_000;

function parseTimeoutMs(value: unknown): number {
  const ms = Number(value);
  return Number.isFinite(ms) && ms > 0 ? ms : DEFAULT_BFF_TIMEOUT_MS;
}

export const env = {
  bffUrl: runtimeEnv.RUNTIME_BFF_URL || import.meta.env.VITE_BFF_URL || "",
  /** How long search and "Hämta ny uppgift" wait for the BFF (PORT-NFR-01.2). */
  bffTimeoutMs: parseTimeoutMs(
    runtimeEnv.RUNTIME_BFF_TIMEOUT_MS || import.meta.env.VITE_BFF_TIMEOUT_MS,
  ),
};
