import { pipeline } from "@huggingface/transformers";

let extract: any = null;
export async function generateEmbedding(text: string) {
  if (!extract) {
    extract = await pipeline(
      "feature-extraction",
      '"onnx-community/all-MiniLM-L6-v2-ONNX"',
    );
  }

  const output = await extract(text, {
    pooling: "mean",
    normalize: true,
  });

  return Array.from(output.data) as number[];
}
