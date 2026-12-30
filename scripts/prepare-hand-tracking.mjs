/**
 * Puts the files of the camera drawer (hand tracking) into public/hand-tracking/, so that the site serves
 * them itself. Runs before `next dev` and `next build`; the folder is git-ignored.
 *
 * A failed download only prints a warning: the page then loads the model from Google (src/lib/drawer/engine.ts).
 */
import fs from "node:fs";
import path from "node:path";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const MODEL_BYTES = 7_819_105;

const root = path.resolve(import.meta.dirname, "..");
const library = path.join(root, "node_modules", "@mediapipe", "tasks-vision");
const wasm = path.join(library, "wasm");
const { version } = JSON.parse(fs.readFileSync(path.join(library, "package.json"), "utf8"));
// The same folder name as in next.config.ts
const target = path.join(root, "public", "hand-tracking", version);
fs.mkdirSync(target, { recursive: true });

for (const file of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  fs.copyFileSync(path.join(wasm, file), path.join(target, file));
}

const model = path.join(target, "hand_landmarker.task");
const isComplete = () => fs.existsSync(model) && fs.statSync(model).size === MODEL_BYTES;
try {
  if (!isComplete()) {
    console.log("[hand-tracking] Downloading the hand model ...");
    const response = await fetch(MODEL_URL, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    fs.writeFileSync(`${model}.new`, Buffer.from(await response.arrayBuffer()));
    fs.renameSync(`${model}.new`, model);
    if (!isComplete()) throw new Error("the file has an unexpected size");
  }
  console.log("[hand-tracking] public/hand-tracking is ready");
} catch (error) {
  fs.rmSync(model, { force: true });
  console.warn(`[hand-tracking] WARNING: no hand model (${error.message}). The page will load it from Google instead.`);
}
