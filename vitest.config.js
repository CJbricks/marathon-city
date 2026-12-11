// Vitest config. Tests run in Node, not in a browser: the simulator has
// no DOM, and the golden fixture is a JSON file on disk.
// The @ alias matches jsconfig so a test can import a route handler.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
  },
  resolve: {
    alias: {
      "@": path.join(root, "src"),
    },
  },
});
