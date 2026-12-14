/**
 * Runs after `next build` (see "build" in package.json).
 *
 * Checks that every route which creates embeddings ships the ONNX Runtime
 * files it needs on Vercel (Linux x64). If a required file is missing, the
 * build FAILS here with a clear message, so a broken deploy never reaches
 * production as "Cannot find module 'onnxruntime-node'".
 *
 * Keep ROUTES in sync with EMBEDDING_ROUTES in next.config.ts.
 */
import fs from "node:fs";
import path from "node:path";

const ROUTES = ["/api/rag/upload", "/api/integrationLLM"];

// Files that must be in the function for onnxruntime-node to load.
const REQUIRED_FILES = [
  "node_modules/@huggingface/transformers/package.json",
  "node_modules/onnxruntime-node/package.json",
  "node_modules/onnxruntime-node/dist/index.js",
  "node_modules/onnxruntime-node/dist/binding.js",
  "node_modules/onnxruntime-common/package.json",
  "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
  "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1",
];

// Binaries that are never used on Vercel and only make the function bigger.
const UNWANTED_PATTERN =
  /onnxruntime-node\/bin\/napi-v\d+\/(darwin|win32|linux\/arm64)\/|libonnxruntime_providers_/;

// Next.js applies outputFileTracingExcludes correctly only on Linux/macOS
// (on Windows it builds the patterns with backslashes, so they never match).
// Vercel builds on Linux, so there unwanted files are an error; locally on
// Windows they are only a warning.
const UNWANTED_IS_ERROR = process.platform !== "win32";

console.log(`[check-trace] Commit: ${process.env.VERCEL_GIT_COMMIT_SHA || "local"}`);

let errors = 0;
let warnings = 0;

for (const route of ROUTES) {
  const traceFile = path.join(".next", "server", "app", route, "route.js.nft.json");

  if (!fs.existsSync(traceFile)) {
    console.error(`[check-trace] MISSING trace file for ${route}: ${traceFile}`);
    errors++;
    continue;
  }

  // Normalise to forward slashes so the checks work on Windows too.
  const tracedFiles = JSON.parse(fs.readFileSync(traceFile, "utf8")).files.map((file) =>
    file.replace(/\\/g, "/"),
  );

  for (const required of REQUIRED_FILES) {
    if (tracedFiles.some((file) => file.endsWith(required))) {
      console.log(`[check-trace] OK       ${route}  ${required}`);
    } else {
      console.error(`[check-trace] MISSING  ${route}  ${required}`);
      errors++;
    }
  }

  const unwanted = tracedFiles.filter((file) => UNWANTED_PATTERN.test(file));
  if (unwanted.length > 0) {
    const label = UNWANTED_IS_ERROR ? "ERROR" : "WARNING";
    console[UNWANTED_IS_ERROR ? "error" : "warn"](
      `[check-trace] ${label}  ${route} ships ${unwanted.length} unused ONNX binaries, e.g. ${unwanted[0]}`,
    );
    if (UNWANTED_IS_ERROR) errors++;
    else warnings++;
  }
}

if (errors > 0) {
  console.error(
    `\n[check-trace] FAILED with ${errors} error(s). ` +
      "Check outputFileTracingIncludes/Excludes in next.config.ts.",
  );
  process.exit(1);
}

if (warnings > 0) {
  console.warn(
    "[check-trace] Passed with warnings (unused binaries are expected in local Windows builds; " +
      "they are removed on Vercel's Linux build).",
  );
} else {
  console.log("[check-trace] All ONNX Runtime files are traced correctly.");
}
