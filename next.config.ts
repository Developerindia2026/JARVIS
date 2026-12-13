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

  // Keep ONNX Runtime as a Node.js external dependency.
  serverExternalPackages: ["onnxruntime-node"],

  // Explicitly include ONNX Runtime and its native binaries in the
  // Vercel serverless function that handles RAG document uploads.
  outputFileTracingIncludes: {
    "/api/rag/upload": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/onnxruntime-common/**/*",
      "./node_modules/@huggingface/transformers/node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/node_modules/onnxruntime-common/**/*",
    ],
  },
};

export default nextConfig;
