import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 200,
  separators: ["\n\n", "\n", " ", ""],
});

export async function ChunkSplitter(text: string) {
  if (!text.trim()) {
    throw new Error("Document text is empty");
  }

  return await splitter.createDocuments([text]);
}
