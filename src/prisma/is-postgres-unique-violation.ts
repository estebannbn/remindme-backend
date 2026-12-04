export function isPostgresUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    const candidate = current as { sqlState?: unknown; code?: unknown; cause?: unknown };
    if (candidate.sqlState === '23505' || candidate.code === '23505') {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}
