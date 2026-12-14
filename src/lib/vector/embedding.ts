import os from "node:os";
import path from "node:path";

const MODEL_ID = "onnx-community/all-MiniLM-L6-v2-ONNX";
export const EMBEDDING_DIMENSIONS = 384;
const BATCH_SIZE = 16;

type EmbeddingTensor = {
  dims: number[];
  tolist: () => number[][];
};

type FeatureExtractor = (
  texts: string | string[],
  options: { pooling: "mean"; normalize: true },
) => Promise<EmbeddingTensor>;

let extractorPromise: Promise<FeatureExtractor> | null = null;

async function loadExtractor(): Promise<FeatureExtractor> {
  // Loaded on demand, so a loading failure can be caught by the caller.
  let transformers: typeof import("@huggingface/transformers");
  try {
    transformers = await import("@huggingface/transformers");
  } catch (error) {
    // Usually means onnxruntime-node was not shipped with the function.
    // Fix: outputFileTracingIncludes in next.config.ts + scripts/check-trace.js.
    throw new Error(
      "[embedding] Failed to load @huggingface/transformers / onnxruntime-node. " +
        "The ONNX Runtime files are probably missing from this deployment. " +
        `Original error: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const { env, pipeline } = transformers;

  // Vercel only allows writes to the temp directory. This also works on Windows.
  env.cacheDir = path.join(os.tmpdir(), "transformers-cache");

  console.log(`[embedding] Loading model ${MODEL_ID} (cache: ${env.cacheDir})`);
  const instance = await pipeline("feature-extraction", MODEL_ID);
  console.log(`[embedding] Model ${MODEL_ID} ready`);
  return instance as unknown as FeatureExtractor;
}

function getExtractor(): Promise<FeatureExtractor> {
  if (!extractorPromise) {
    extractorPromise = loadExtractor().catch((error) => {
      // Allow a later request to retry.
      extractorPromise = null;
      throw error;
    });
  }

  return extractorPromise;
}

export async function EmbeddingDocument(texts: string[]): Promise<number[][]> {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  if (texts.some((text) => typeof text !== "string" || !text.trim())) {
    throw new Error("Embedding input must contain non-empty strings only.");
  }

  const extractor = await getExtractor();
  const allEmbeddings: number[][] = [];

  // Process in small batches to limit memory usage.
  for (let start = 0; start < texts.length; start += BATCH_SIZE) {
    const batch = texts.slice(start, start + BATCH_SIZE);
    const output = await extractor(batch, {
      pooling: "mean",
      normalize: true,
    });

    const vectors = output.tolist();

    if (
      vectors.length !== batch.length ||
      vectors.some((vector) => vector.length !== EMBEDDING_DIMENSIONS)
    ) {
      throw new Error(
        `Embedding dimension mismatch. Expected ${EMBEDDING_DIMENSIONS} dimensions.`,
      );
    }

    allEmbeddings.push(...vectors);
  }

  return allEmbeddings;
}

export async function SingleEmbeddingQuery(text: string): Promise<number[]> {
  const [embedding] = await EmbeddingDocument([text]);
  if (!embedding) {
    throw new Error("Could not generate query embedding.");
  }
  return embedding;
}
