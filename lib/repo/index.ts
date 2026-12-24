import { InMemoryCatalogRepository, InMemoryStateRepository } from "./memory";
import type { Repositories } from "./types";

/**
 * Repository factory. REPO_BACKEND selects the implementation:
 *   memory   (default) bundled JSON catalog + in-memory state, ₹0, no setup
 *   postgres           not bundled yet — implement CatalogRepository /
 *                      StateRepository against DATABASE_URL and return them
 *                      here; see lib/repo/README.md for schema + seed steps.
 * An unknown value falls back to memory rather than crashing the deployment.
 */
function createRepositories(): Repositories {
  const backend = (process.env.REPO_BACKEND || "memory").toLowerCase();
  if (backend !== "memory") {
    console.error(
      JSON.stringify({
        level: "warn",
        event: "repo_backend_fallback",
        requested: backend,
        using: "memory",
        hint: "See lib/repo/README.md to add the Postgres implementation.",
      }),
    );
  }
  return { catalog: new InMemoryCatalogRepository(), state: new InMemoryStateRepository() };
}

export const repo: Repositories = createRepositories();
export type { CatalogRepository, StateRepository, Repositories } from "./types";
