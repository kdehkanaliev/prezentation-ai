import { createHash } from 'crypto';
import { SourceType } from '../../generated/prisma/enums';

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'utm_campaign',
  'utm_content',
  'utm_medium',
  'utm_source',
  'utm_term',
]);

export function cleanText(value: unknown, maxLength?: number): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  return maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

export function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => cleanText(item, 255))
    .filter((item): item is string => item !== null);
}

export function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

export function normalizeDoi(value: unknown): string | null {
  const raw = cleanText(value, 255)?.toLowerCase();

  if (!raw) {
    return null;
  }

  const normalized = raw
    .replace(/^doi:\s*/, '')
    .replace(/^(https?:\/\/)?(www\.)?(dx\.)?doi\.org\//, '');

  return /^10\.\d{4,9}\/\S+$/.test(normalized) ? normalized : null;
}

export function isHttpUrl(value: unknown): value is string {
  const raw = cleanText(value);

  if (!raw) {
    return false;
  }

  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeUrl(value: unknown): string | null {
  if (!isHttpUrl(value)) {
    return null;
  }

  const parsed = new URL(value);
  parsed.hash = '';
  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';

  const entries = Array.from(parsed.searchParams.entries())
    .filter(([key]) => !TRACKING_PARAMS.has(key.toLowerCase()))
    .sort(([left], [right]) => left.localeCompare(right));

  parsed.search = '';

  for (const [key, item] of entries) {
    parsed.searchParams.append(key, item);
  }

  const normalized = `${parsed.host}${parsed.pathname}${parsed.search}`;

  if (normalized.length <= 2048) {
    return normalized;
  }

  return `sha256:${createHash('sha256').update(normalized).digest('hex')}`;
}

export function parseFullDate(value: unknown): Date | null {
  let parts: number[] | null = null;

  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());

    if (match) {
      parts = [Number(match[1]), Number(match[2]), Number(match[3])];
    }
  } else if (Array.isArray(value) && value.length >= 3) {
    parts = value.slice(0, 3).map(Number);
  }

  if (!parts || parts.some((part) => !Number.isInteger(part))) {
    return null;
  }

  const [year, month, day] = parts;

  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function reconstructAbstract(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const positions: Array<{ word: string; position: number }> = [];

  for (const [word, indexes] of Object.entries(value)) {
    if (!Array.isArray(indexes)) {
      continue;
    }

    for (const index of indexes) {
      if (typeof index === 'number' && Number.isInteger(index)) {
        positions.push({ word, position: index });
      }
    }
  }

  if (positions.length === 0) {
    return null;
  }

  positions.sort((left, right) => left.position - right.position);

  return positions
    .map((item) => item.word)
    .join(' ')
    .slice(0, 50000);
}

export function mapSourceType(value: unknown): SourceType {
  const normalized = cleanText(value)?.toLowerCase() ?? '';

  if (/(monograph|book|encyclopedia)/.test(normalized)) {
    return SourceType.BOOK;
  }

  if (/(report|standard|regulation|official)/.test(normalized)) {
    return SourceType.OFFICIAL_DOCUMENT;
  }

  if (/(statistic|dataset|data-paper)/.test(normalized)) {
    return SourceType.STATISTICS;
  }

  if (/(article|paper|review|preprint|chapter|conference|proceedings|journal)/.test(normalized)) {
    return SourceType.SCIENTIFIC_PAPER;
  }

  return SourceType.WEBSITE;
}

export function toJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return { value };
}
