import { Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { ApiEnv } from '../config/env';
import type { Database } from '../db/client';
import { DB } from '../db/database.module';
import { users } from '../db/schema';
import type { Role } from './access.decorators';
import { LoginLimiter } from './login-limiter';
import { checkPassword } from './passwords';
import { SessionsService } from './sessions.service';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly env: ApiEnv,
    private readonly limiter: LoginLimiter,
    private readonly sessions: SessionsService,
  ) {}

  /** Returns a session token. */
  async login(email: string, password: string, address?: string): Promise<string> {
    // The address goes first, so a blocked visitor cannot use up someone else's email limit.
    this.limiter.countAddress(address);
    this.limiter.countEmail(email);
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    const matches = await checkPassword(user?.passwordHash, password);
    // One message for every cause, so it does not reveal which accounts exist.
    if (!user || !matches || !user.active) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    this.limiter.succeeded(email);
    return this.sessions.create(user.id);
  }

  /** Signs in as the shared demo account for a role. Does not exist outside demo mode. */
  async demoLogin(role: Role, address?: string): Promise<string> {
    if (this.env.DEMO_MODE !== 'true') throw new NotFoundException();
    this.limiter.countAddress(address);
    const [user] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.isDemo, true), eq(users.role, role), eq(users.active, true)))
      .orderBy(asc(users.email))
      .limit(1);
    if (!user) throw new NotFoundException('No demo account for this role');
    return this.sessions.create(user.id);
  }
}
