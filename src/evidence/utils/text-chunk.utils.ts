export interface TextChunk {
  index: number;
  text: string;
}

export function chunkText(
  text: string,
  chunkSize: number,
  overlap: number,
  maxChunks: number,
): TextChunk[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();

  if (!normalized) {
    return [];
  }

  if (normalized.length <= chunkSize) {
    return [{ index: 0, text: normalized }];
  }

  const step = Math.max(1, chunkSize - overlap);
  const chunks: TextChunk[] = [];

  for (
    let start = 0, index = 0;
    start < normalized.length && chunks.length < maxChunks;
    start += step, index += 1
  ) {
    chunks.push({
      index,
      text: normalized.slice(start, start + chunkSize),
    });
  }

  return chunks;
}
