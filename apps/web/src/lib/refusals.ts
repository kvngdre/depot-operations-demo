import 'server-only';

const UNKNOWN =
  'The system did not answer, so we cannot tell whether this worked. Check before trying again.';

/** Explains a failed request in plain words. The API's own sentences are written for the screen. */
export async function explainFailure(
  response: Response | undefined,
  thing = 'order',
): Promise<string> {
  if (!response) return UNKNOWN;
  switch (response.status) {
    case 409: {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      return body.message ?? `This ${thing} has changed since the page was loaded.`;
    }
    case 400:
      return 'Some details are missing or not valid. Check them and try again.';
    case 403:
      return 'Your role cannot do this.';
    case 404:
      return `This ${thing} could not be found.`;
    default:
      return UNKNOWN;
  }
}
