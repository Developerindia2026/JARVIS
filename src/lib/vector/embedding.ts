import { pipeline } from "@huggingface/transformers";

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

async function getExtractor(): Promise<FeatureExtractor> {
  if (!extractorPromise) {
    extractorPromise = pipeline("feature-extraction", MODEL_ID)
      .then((instance) => instance as unknown as FeatureExtractor)
      .catch((error) => {
        // Allow a later request to retry if model download/loading fails.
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

  // Process in small batches to avoid high memory usage on the Next.js server.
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
