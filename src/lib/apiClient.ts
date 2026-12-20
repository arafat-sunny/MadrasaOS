/**
 * Helper for calling optional Express `/api/*` endpoints gracefully.
 *
 * On full-stack deployments (local dev / Node server.ts / Cloud Run), Express
 * responds with `application/json`.
 * On static SPA hosts (e.g. Vercel free tier serving only Vite `dist/`),
 * `/api/*` returns HTTP 404 or plain-text/HTML ("The page could not be found").
 *
 * Returning `available: false` lets callers run matching client-side validation
 * while Firestore Security Rules remain the authoritative backend guard.
 */
export async function parseJsonOrUnavailable<T = Record<string, unknown>>(
  res: Response,
): Promise<{available: true; data: T} | {available: false}> {
  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 && !contentType.includes('application/json')) {
    return {available: false};
  }
  if (!contentType.includes('application/json')) {
    return {available: false};
  }
  try {
    const data = (await res.json()) as T;
    return {available: true, data};
  } catch {
    return {available: false};
  }
}

const RESERVED_SLUGS = new Set([
  'admin',
  'platform',
  'api',
  'login',
  'register',
  'public',
  'system',
  'profile',
  'madrasa',
  'www',
  'app',
]);

export function validateSlugLocally(rawSlug: string): {
  valid: boolean;
  slug?: string;
  error?: string;
} {
  const normalized = rawSlug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (normalized.length < 3 || normalized.length > 64) {
    return {
      valid: false,
      error: 'Slug must be between 3 and 64 lowercase alphanumeric characters or hyphens.',
    };
  }
  if (RESERVED_SLUGS.has(normalized)) {
    return {
      valid: false,
      error: 'This slug is reserved by MadrasaOS.',
    };
  }
  return {valid: true, slug: normalized};
}
