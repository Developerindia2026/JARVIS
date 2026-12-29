/** Bundles the Jarvis PC Agent (src/agent) into one file that users download from the site. */
import { build } from "esbuild";

await build({
  entryPoints: ["src/agent/main.ts"],
  outfile: "public/jarvis-agent.cjs",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  legalComments: "none",
  logLevel: "warning",
});
console.log("[build-agent] public/jarvis-agent.cjs is ready");
