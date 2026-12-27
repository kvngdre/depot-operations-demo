import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, lte } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import type { Database, Transaction } from '../db/client';
import { DB } from '../db/database.module';
import { sessions, users } from '../db/schema';
import type { CurrentUserData } from './auth.types';

export const SESSION_MS = 12 * 60 * 60_000;

// A fast hash is fine here: unlike a password, a token is 256 random bits and cannot be guessed.
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Returns the only copy of the token. The database keeps just its hash. */
  async create(userId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.db.delete(sessions).where(lte(sessions.expiresAt, new Date(now)));
    await this.db
      .insert(sessions)
      .values({ tokenHash: hashToken(token), userId, expiresAt: new Date(now + SESSION_MS) });
    return token;
  }

  /** Reads the user on every request, so a changed role or disabled account applies at once. */
  async findUser(token: string): Promise<CurrentUserData | undefined> {
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        customerId: users.customerId,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          gt(sessions.expiresAt, new Date()),
          eq(users.active, true),
        ),
      );
    return user;
  }

  async end(token: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }

  async endAllFor(tx: Transaction, userId: string): Promise<void> {
    await tx.delete(sessions).where(eq(sessions.userId, userId));
  }
}
