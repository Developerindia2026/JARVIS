export function chunkText(
  text: string,
  chunkSize = 500,
  overlap = 50,
): string[] {
  const words = text.trim().split(/\s+/);

  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += chunkSize - overlap) {
    const chunk = words.slice(i, i + chunkSize).join(" ");

    if (chunk.trim()) {
      chunks.push(chunk);
    }
  }

  return chunks;
}
