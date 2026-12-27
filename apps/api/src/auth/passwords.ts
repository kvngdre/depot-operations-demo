import { hash, verify } from '@node-rs/argon2';

export const hashPassword = (password: string): Promise<string> => hash(password);

let decoy: Promise<string> | undefined;

/**
 * Always does the full hashing work, even with no stored hash. Otherwise a fast refusal would
 * reveal which email addresses have accounts.
 */
export async function checkPassword(stored: string | undefined, password: string) {
  const usable = stored?.startsWith('$argon2') ? stored : undefined;
  const matches = await verify(usable ?? (await (decoy ??= hash('decoy'))), password);
  return usable !== undefined && matches;
}
