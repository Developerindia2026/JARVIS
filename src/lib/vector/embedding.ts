import { pipeline } from "@huggingface/transformers";
import { Embeddings } from "@langchain/core/embeddings";

let model: any;

async function getModel() {
  if (!model) {
    model = await pipeline(
      "feature-extraction",
      "Xenova/multilingual-e5-small",
    );
  }

  return model;
}

export class JarvisEmbeddings extends Embeddings {
  constructor() {
    super({});
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const ai = await getModel();

    const result = await ai(
      texts.map((text) => `passage: ${text}`),
      { pooling: "mean", normalize: true },
    );

    return result.tolist();
  }

  async embedQuery(text: string): Promise<number[]> {
    const ai = await getModel();

    const result = await ai(`query: ${text}`, {
      pooling: "mean",
      normalize: true,
    });

    return result.tolist()[0];
  }
}

export const embeddings = new JarvisEmbeddings();
