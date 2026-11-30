/**
 * E2E specs run against a dedicated database so append-only ledger and audit
 * rows never touch development or production data.
 */
export function useTestDatabase(): string {
  const base = process.env.TEST_DATABASE_URL;

  if (base) {
    process.env.DATABASE_URL = base;
    return base;
  }

  const current = process.env.DATABASE_URL;

  if (!current) {
    throw new Error("DATABASE_URL is required for E2E tests");
  }

  const url = new URL(current);
  const testName = process.env.TEST_DATABASE_NAME ?? "sentinelpay_test";
  url.pathname = `/${testName}`;
  process.env.DATABASE_URL = url.toString();

  return url.toString();
}
