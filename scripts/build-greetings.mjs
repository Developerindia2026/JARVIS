/** Records the greetings of src/lib/greeting.ts in Jarvis's voice for the Windows app (desktop-agent/voice). */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const target = "desktop-agent/voice";
const bundle = path.resolve("node_modules/.cache/jarvis-greetings.mjs");
await build({
  stdin: { contents: 'export { speakToWav } from "@/lib/voice/engine"; export { WAKE_GREETINGS } from "@/lib/greeting";', resolveDir: ".", loader: "ts" },
  outfile: bundle,
  bundle: true,
  platform: "node",
  format: "esm",
  external: ["sherpa-onnx-node"],
  logLevel: "warning",
});
const { speakToWav, WAKE_GREETINGS } = await import(pathToFileURL(bundle).href);

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
let count = 0;
for (const [part, texts] of Object.entries(WAKE_GREETINGS)) {
  for (const [index, text] of texts.entries()) {
    fs.writeFileSync(path.join(target, `${part}-${index}.wav`), await speakToWav(text));
    count += 1;
  }
}
console.log(`[build-greetings] ${count} greetings are in ${target}`);
