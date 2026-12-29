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
  // Same text as AGENT_MARK in src/lib/device/setup.ts
  banner: { js: "//JARVIS-PC-AGENT" },
  logLevel: "warning",
});
console.log("[build-agent] public/jarvis-agent.cjs is ready");
