export interface SessionCookie {
  value: string;
  maxAge: number | undefined;
  secure: boolean;
}

/** Reads the API's Set-Cookie header, so its lifetime and Secure setting are decided in one place. */
export function parseSessionCookie(headers: string[], name: string): SessionCookie | undefined {
  const header = headers.find((value) => value.startsWith(`${name}=`));
  if (!header) return undefined;
  const [pair = '', ...attributes] = header.split(';').map((part) => part.trim());
  const maxAge = attributes.find((part) => part.toLowerCase().startsWith('max-age='));
  return {
    value: pair.slice(name.length + 1),
    maxAge: maxAge ? Number(maxAge.slice('max-age='.length)) : undefined,
    secure: attributes.some((part) => part.toLowerCase() === 'secure'),
  };
}
