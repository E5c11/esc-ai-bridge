import { configDefaults, defineConfig } from "vitest/config";

// Default unit tests. The Firestore rules tests need the emulator; they run with `npm run test:rules`.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/rules/**"],
  },
});
