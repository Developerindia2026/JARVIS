import { pipeline } from "@huggingface/transformers";

let model: any;

// telling the model that we want to convert document into the vector
async function GetModel() {
  if (!model) {
    model = await pipeline(
      "feature-extraction",
      "Xenova/multilingual-e5-small",
    );
  }
  return model;
}

//embedded large documment
export async function EmbeddingDocument(texts: string[]) {
  const ai = await GetModel();

  // knowing which text needs to embeed
  const result = await ai(
    texts.map((text) => `passage: ${text}`),
    { pooling: "mean", normalize: true },
  );
  //conver the result in javascript
  return result.tolist();
}

//embedding single words into vector embedding
export async function EmbeddedQuery(text: string) {
  const ai = await GetModel();

  const result = await ai(`query: ${text}`, {
    pooling: "mean",
    normalize: true,
  });

  return result.tolist()[0];
}
