/** The address the Next.js server uses. It is read at run time and never sent to the browser. */
const baseUrl = () => process.env.API_INTERNAL_URL ?? 'http://localhost:3001';

export async function isApiHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl()}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
