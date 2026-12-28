import { isValidObjectId, Types } from 'mongoose';
import ConnectDB from '@/lib/database';
import chunkData from '@/models/chunkData';
import { SingleEmbeddingQuery } from './embedding';

type Chunk = { text?: string; filename?: string; embedding?: number[] };

const MAX_CHUNKS = 6;

function toContext(chunks: Chunk[]): string {
  return chunks
    .filter((chunk) => chunk.text?.trim())
    .map((chunk) => `Source: ${chunk.filename || 'Uploaded document'}\n${chunk.text}`)
    .join('\n\n---\n\n');
}

/** Best chunks of one document. Works right after the upload, before the search index catches up. */
async function fromDocument(message: string, userId: string, documentId: string): Promise<string> {
  const [query] = await Promise.all([SingleEmbeddingQuery(message), ConnectDB()]);
  const chunks: Chunk[] = await chunkData.aggregate([
    { $match: { documentId: new Types.ObjectId(documentId), 'metadata.userId': userId } },
    { $sort: { chunkIndex: 1 } },
    { $limit: 2000 },
    { $project: { _id: 0, text: 1, embedding: 1, filename: '$metadata.filename' } },
  ]);
  if (chunks.length <= MAX_CHUNKS) return toContext(chunks);

  // Vectors are normalised, so the dot product is the similarity
  const ranked = chunks
    .map((chunk) => ({ chunk, score: query.reduce((sum, v, i) => sum + v * (chunk.embedding?.[i] ?? 0), 0) }))
    .sort((a, b) => b.score - a.score)
    .map(({ chunk }) => chunk);
  // The opening says what the document is about, which "summarise this" needs
  return toContext([...new Set([chunks[0], ...ranked])].slice(0, MAX_CHUNKS));
}

/** Searches only documents that belong to this user. */
export async function retrieveContext(message: string, userId: string, documentId?: string): Promise<string> {
  if (documentId && isValidObjectId(documentId)) return fromDocument(message, userId, documentId);

  const [queryVector] = await Promise.all([SingleEmbeddingQuery(message), ConnectDB()]);
  return toContext(
    await chunkData.aggregate([
      {
        $vectorSearch: {
          index: 'vector_index',
          path: 'embedding',
          queryVector,
          numCandidates: 50,
          limit: MAX_CHUNKS,
          filter: { 'metadata.userId': userId },
        },
      },
      { $project: { _id: 0, text: 1, filename: '$metadata.filename' } },
    ])
  );
}
