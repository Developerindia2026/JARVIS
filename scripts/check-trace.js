const fs = require("fs");

const needed = [
  "node_modules/onnxruntime-node/package.json",
  "node_modules/onnxruntime-node/dist/index.js",
  "node_modules/onnxruntime-node/bin/napi-v6/linux/x64/onnxruntime_binding.node",
];

console.log("Commit:", process.env.VERCEL_GIT_COMMIT_SHA || "local");

for (const route of ["rag/upload", "integrationLLM"]) {
  const file = `.next/server/app/api/${route}/route.js.nft.json`;
  const files = JSON.parse(fs.readFileSync(file, "utf8")).files;
  for (const n of needed) {
    const found = files.some((f) => f.endsWith(n));
    console.log(found ? "OK     " : "MISSING", route, n);
  }
}
