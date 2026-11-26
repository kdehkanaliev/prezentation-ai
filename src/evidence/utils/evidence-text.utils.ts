import { createHash } from 'crypto';

export function normalizeEvidenceText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function hashExcerpt(sourceId: string, excerpt: string): string {
  return createHash('sha256')
    .update(`${sourceId}:${normalizeEvidenceText(excerpt)}`)
    .digest('hex');
}

export function containsExactExcerpt(excerpt: string, content: string): boolean {
  if (!excerpt.trim() || !content.trim()) {
    return false;
  }

  if (content.includes(excerpt)) {
    return true;
  }

  const normalizedExcerpt = normalizeEvidenceText(excerpt);

  return normalizedExcerpt.length > 0
    ? normalizeEvidenceText(content).includes(normalizedExcerpt)
    : false;
}

function tokenize(value: string): string[] {
  return normalizeEvidenceText(value).match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function recoverExactExcerpt(
  excerpt: string,
  content: string,
): string | null {
  const directIndex = content.indexOf(excerpt);

  if (directIndex >= 0) {
    return excerpt;
  }

  const excerptTokens = excerpt
    .trim()
    .split(/\s+/)
    .map((token) => normalizeEvidenceText(token))
    .filter(Boolean);

  if (excerptTokens.length === 0) {
    return null;
  }

  const tokenPattern = /\S+/g;
  const contentTokens: Array<{ value: string; start: number; end: number }> = [];
  let match: RegExpExecArray | null;

  while ((match = tokenPattern.exec(content)) !== null) {
    contentTokens.push({
      value: normalizeEvidenceText(match[0]),
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  for (let start = 0; start <= contentTokens.length - excerptTokens.length; start += 1) {
    let matches = true;

    for (let offset = 0; offset < excerptTokens.length; offset += 1) {
      if (contentTokens[start + offset].value !== excerptTokens[offset]) {
        matches = false;
        break;
      }
    }

    if (matches) {
      return content.slice(
        contentTokens[start].start,
        contentTokens[start + excerptTokens.length - 1].end,
      );
    }
  }

  return null;
}

export function excerptSimilarity(excerpt: string, content: string): number {
  if (containsExactExcerpt(excerpt, content)) {
    return 1;
  }

  const excerptTokens = tokenize(excerpt);
  const contentTokens = tokenize(content);

  if (excerptTokens.length === 0 || contentTokens.length === 0) {
    return 0;
  }

  const counts = new Map<string, number>();

  for (const token of contentTokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  let matched = 0;

  for (const token of excerptTokens) {
    const available = counts.get(token) ?? 0;

    if (available > 0) {
      matched += 1;
      counts.set(token, available - 1);
    }
  }

  return Number((matched / excerptTokens.length).toFixed(4));
}

export function excerptSnippet(
  content: string,
  excerpt: string,
  radius = 900,
): string {
  const index = content.indexOf(excerpt);

  if (index < 0) {
    return content.slice(0, radius * 3);
  }

  return content.slice(
    Math.max(0, index - radius),
    Math.min(content.length, index + excerpt.length + radius),
  );
}
