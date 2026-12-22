/** Fake Drive error responses for the unit tests. */
export function driveError(status: number, reason?: string): Response {
  const body = { error: { code: status, errors: reason ? [{ reason }] : [] } };
  return new Response(JSON.stringify(body), { status });
}
