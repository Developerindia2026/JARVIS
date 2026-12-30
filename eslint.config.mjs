import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Electron main/preload files are CommonJS, so require() is correct there.
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Built by scripts/build-agent.mjs
    "public/jarvis-agent.cjs",
    "desktop-agent/src/listener.js",
    "desktop-agent/dist/**",
    "public/hand-tracking/**",
  ]),
]);

export default eslintConfig;
