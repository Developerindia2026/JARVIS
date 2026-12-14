import type { NextConfig } from "next";

/**
 * Routes that create embeddings with Transformers.js (src/lib/vector/embedding.ts).
 * These are the only routes that need ONNX Runtime. If you add another route
 * that calls the embedding helpers, add its path here AND in scripts/check-trace.mjs.
 */
const EMBEDDING_ROUTES = ["/api/rag/upload", "/api/integrationLLM"];

/**
 * Transformers.js loads "onnxruntime-node" at runtime with require(). It is an
 * external package, so Next.js must copy it (and its native binary) into the
 * Vercel function. Without these files production fails with:
 *   "Cannot find module 'onnxruntime-node'"
 */
const ONNX_RUNTIME_FILES = [
  "./node_modules/onnxruntime-node/**/*",
  "./node_modules/onnxruntime-common/**/*",
  // Used only if npm installs a nested copy under transformers.
  "./node_modules/@huggingface/transformers/node_modules/onnxruntime-node/**/*",
  "./node_modules/@huggingface/transformers/node_modules/onnxruntime-common/**/*",
];

/**
 * Vercel functions run on Linux x64 without a GPU, so every other binary is
 * dead weight. Best effort only: Next.js 16 (Turbopack) currently does not
 * remove files that the tracer itself found, so these may still be shipped.
 * scripts/check-trace.mjs prints a warning when that happens.
 * The big GPU (CUDA) files are prevented at install time instead, in .npmrc.
 */
const UNUSED_ONNX_BINARIES = [
  "./node_modules/**/onnxruntime-node/bin/napi-v*/darwin/**",
  "./node_modules/**/onnxruntime-node/bin/napi-v*/win32/**",
  "./node_modules/**/onnxruntime-node/bin/napi-v*/linux/arm64/**",
  // CUDA/TensorRT GPU providers (hundreds of MB) that the onnxruntime-node
  // install script downloads on Linux x64. Only the CPU runtime is used.
  "./node_modules/**/onnxruntime-node/bin/napi-v*/linux/x64/libonnxruntime_providers_*",
];

function forEachRoute(files: string[]): Record<string, string[]> {
  return Object.fromEntries(EMBEDDING_ROUTES.map((route) => [route, files]));
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },

  // Load Transformers.js and ONNX Runtime from node_modules at runtime
  // instead of bundling them (they contain native .node binaries).
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],

  outputFileTracingIncludes: forEachRoute(ONNX_RUNTIME_FILES),
  outputFileTracingExcludes: forEachRoute(UNUSED_ONNX_BINARIES),
};

export default nextConfig;
