/**
 * Downloads the offline Hindi male voice used by /api/tts (JARVIS voice).
 *
 * Runs automatically before `next dev` and `next build` (predev / prebuild in
 * package.json). The model is ~36 MB unpacked, so it is not committed to git;
 * it lives in models/tts/ (git-ignored) and is shipped with the /api/tts
 * function through outputFileTracingIncludes in next.config.ts.
 *
 * Voice is chosen with JARVIS_TTS_VOICE (default "rohan"):
 *   rohan   - IIT Madras "Hindi Mono Male" dataset
 *   pratham - male, CC BY-NC-SA 4.0 (non-commercial use only)
 *
 * A failed download only prints a warning: /api/tts then answers 503 and the
 * browser falls back to its built-in voice, so dev/build never breaks here.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const VOICE = (process.env.JARVIS_TTS_VOICE || "rohan").trim();
const NAME = `vits-piper-hi_IN-${VOICE}-medium-int8`;
const URL = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${NAME}.tar.bz2`;

const root = path.resolve(import.meta.dirname, "..");
const targetDir = path.join(root, "models", "tts");
const modelDir = path.join(targetDir, NAME);
const modelFile = path.join(modelDir, `hi_IN-${VOICE}-medium.onnx`);

async function main() {
  if (fs.existsSync(modelFile)) {
    console.log(`[tts-model] ${NAME} already present`);
    return;
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const archive = path.join(targetDir, `${NAME}.tar.bz2`);

  console.log(`[tts-model] Downloading ${NAME} ...`);
  const response = await fetch(URL, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok || !response.body) {
    throw new Error(`download failed: HTTP ${response.status}`);
  }
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(archive));

  // tar handles .bz2 on Windows 10+, macOS and Linux (needs bzip2 on Linux).
  execFileSync("tar", ["-xjf", path.basename(archive)], { cwd: targetDir, stdio: ["ignore", "inherit", "inherit"], timeout: 120_000 });
  fs.rmSync(archive, { force: true });

  if (!fs.existsSync(modelFile)) throw new Error(`model file missing after extract: ${modelFile}`);
  console.log(`[tts-model] Ready: ${path.relative(root, modelDir)}`);
}

main().catch((error) => {
  console.warn(
    `[tts-model] WARNING: could not prepare the JARVIS voice (${error.message}). ` +
      "Voice replies will use the browser's built-in voice instead.",
  );
});
