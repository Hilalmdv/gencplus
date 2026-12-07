import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // Each file gets its own process and its own in-memory database.
    pool: "forks",
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
