import type { NextConfig } from "next";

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

  // Load Transformers.js and ONNX Runtime from node_modules at runtime.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node"],

  // Include ONNX Runtime and its native binaries in every route trace.
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/onnxruntime-common/**/*",
      "./node_modules/@huggingface/transformers/node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/node_modules/onnxruntime-common/**/*",
    ],
  },

  // Drop macOS and Windows binaries to keep the functions smaller.
  outputFileTracingExcludes: {
    "/*": [
      "./node_modules/**/onnxruntime-node/bin/napi-v*/darwin/**",
      "./node_modules/**/onnxruntime-node/bin/napi-v*/win32/**",
    ],
  },
};

export default nextConfig;
