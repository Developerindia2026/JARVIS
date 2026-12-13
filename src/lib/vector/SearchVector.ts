import ConnectDB from "@/lib/database";
import Document from "@/models/document";
import chunkData from "@/models/chunkData";

import { MongoDBAtlasVectorSearch } from "@langchain/mongodb";
import { embeddings } from "@/lib/vector/embedding";

const vectorStore = new MongoDBAtlasVectorSearch(embeddings, {
  collection: chunkData.collection as any,
  indexName: "jarvis_vector_index",
  textKey: "text",
  embeddingKey: "embedding",
});

export async function saveChunks(
  documentId: string,
  chunks: string[],
  metaData = {},
) {
  await ConnectDB();

  if (!chunks.length) return 0;

  await chunkData.deleteMany({
    "metadata.documentId": documentId,
  });

  await vectorStore.addDocuments(
    chunks.map((text, index) => ({
      pageContent: text,
      metadata: {
        documentId,
        chunkIndex: index,
        ...metaData,
      },
    })),
  );

  await Document.findByIdAndUpdate(documentId, {
    totalchunk: chunks.length,
    status: "success",
  });

  return chunks.length;
}

export async function searchChunks(query: string, limit = 5) {
  await ConnectDB();

  return vectorStore.similaritySearchWithScore(query, limit);
}
