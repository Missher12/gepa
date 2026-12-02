import { protectedTicketPhotoFilename } from './imageReferencePolicy.js';

const storedImageReference = /^\/api\/images\/([a-zA-Z0-9_-]+\.(?:png|jpe?g|gif|webp))$/i;

function collectReferences(
  value: unknown,
  extract: (candidate: string) => string | null,
  result = new Set<string>(),
  visited = new Set<object>(),
): Set<string> {
  if (typeof value === 'string') {
    const reference = extract(value);
    if (reference) result.add(reference);
    return result;
  }
  if (!value || typeof value !== 'object' || visited.has(value)) return result;
  visited.add(value);

  if (Array.isArray(value)) {
    for (const item of value) collectReferences(item, extract, result, visited);
  } else {
    for (const item of Object.values(value)) collectReferences(item, extract, result, visited);
  }
  return result;
}

function orphanedReferences(
  before: unknown,
  after: unknown,
  extract: (candidate: string) => string | null,
): string[] {
  const previous = collectReferences(before, extract);
  const current = collectReferences(after, extract);
  return [...previous].filter(filename => !current.has(filename));
}

export function orphanedStoredImageFilenames(before: unknown, after: unknown): string[] {
  return orphanedReferences(before, after, value => storedImageReference.exec(value)?.[1] || null);
}

export function orphanedProtectedPhotoFilenames(before: unknown, after: unknown): string[] {
  return orphanedReferences(before, after, value => protectedTicketPhotoFilename(value));
}
