/**
 * Returns true if MongoDB rejected a write because a unique value already exists
 * (error code 11000, e.g. an email that is already registered)
 */
export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
