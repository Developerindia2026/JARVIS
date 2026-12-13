export function ChunkCharaters(text: string, chunkSize = 1000, overlap = 150) {
  const chunks = [];

  for (let i = 0; i < text.length; i += chunkSize - overlap) {
    const chunk = text.slice(i, i + chunkSize).trim();

    if (chunk) chunks.push(chunk);
  }

  return chunks;
}
