import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../auth/passwords';
import { SessionsService } from '../auth/sessions.service';
import { RuleViolation } from '../common/api-error';
import { ApiEnv } from '../config/env';
import type { Database } from '../db/client';
import { DB } from '../db/database.module';
import { findDatabaseError } from '../db/errors';
import { users } from '../db/schema';
import type { CreateUserRequest, UpdateUserRequest, UserResponse } from './users.dto';

/** Reserved for examples, so an address here can never belong to a real person. */
const DEMO_DOMAIN = '@demo.example';

/** Every column except the password hash, which never leaves this service. */
const visible = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  customerId: users.customerId,
  isDemo: users.isDemo,
  active: users.active,
  createdAt: users.createdAt,
};

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
    private readonly env: ApiEnv,
  ) {}

  list(): Promise<UserResponse[]> {
    return this.db.select(visible).from(users).orderBy(asc(users.name), asc(users.id));
  }

  async create(actorId: string, request: CreateUserRequest): Promise<UserResponse> {
    const { password, email, name, role } = request;
    // The demo Admin login is public, so emails typed there would be shown to other visitors.
    if (this.env.DEMO_MODE === 'true' && !email.endsWith(DEMO_DOMAIN)) {
      throw new RuleViolation(
        'DEMO_EMAIL_ONLY',
        `In this demo, use an email ending ${DEMO_DOMAIN}`,
      );
    }
    const customerId = customerFor(role, request.customerId);
    const passwordHash = await hashPassword(password);

    return translateErrors(() =>
      this.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, name, role, customerId, passwordHash })
          .returning(visible);
        await this.audit.record(tx, {
          actorId,
          action: 'user.created',
          entityType: 'user',
          entityId: user!.id,
          after: { email, name, role, customerId, active: true },
        });
        return user!;
      }),
    );
  }

  async update(actorId: string, id: string, request: UpdateUserRequest): Promise<UserResponse> {
    return translateErrors(() =>
      this.db.transaction(async (tx) => {
        // Locked, so the "before" values in the audit entry cannot be out of date.
        const [current] = await tx
          .select(visible)
          .from(users)
          .where(eq(users.id, id))
          .for('update');
        if (!current) throw new NotFoundException('User not found');
        if (current.isDemo) {
          throw new RuleViolation('DEMO_ACCOUNT', 'Shared demo accounts cannot be changed');
        }

        const role = request.role ?? current.role;
        const next = {
          name: request.name ?? current.name,
          role,
          customerId: customerFor(
            role,
            request.customerId ?? (role === 'CUSTOMER' ? current.customerId : undefined),
          ),
          active: request.active ?? current.active,
        };
        const fields = ['name', 'role', 'customerId', 'active'] as const;
        const changed = fields.filter((field) => next[field] !== current[field]);
        if (changed.length === 0) return current;

        const permissionsChanged = changed.some((field) => field !== 'name');
        if (permissionsChanged && id === actorId) {
          throw new RuleViolation('OWN_PERMISSIONS', 'You cannot change your own permissions');
        }

        const [user] = await tx.update(users).set(next).where(eq(users.id, id)).returning(visible);
        if (!next.active) await this.sessions.endAllFor(tx, id);
        const pick = (source: typeof next) =>
          Object.fromEntries(changed.map((field) => [field, source[field]]));
        await this.audit.record(tx, {
          actorId,
          action: permissionsChanged ? 'user.permissions_changed' : 'user.updated',
          entityType: 'user',
          entityId: id,
          before: pick(current),
          after: pick(next),
        });
        return user!;
      }),
    );
  }
}

/** Customer users belong to a company, and staff never do. */
function customerFor(role: UserResponse['role'], customerId: string | null | undefined) {
  if (role === 'CUSTOMER' && !customerId) {
    throw new RuleViolation('CUSTOMER_REQUIRED', 'A customer user must belong to a customer');
  }
  if (role !== 'CUSTOMER' && customerId) {
    throw new RuleViolation('CUSTOMER_NOT_ALLOWED', 'Staff users cannot belong to a customer');
  }
  return customerId ?? null;
}

/** The database has the final say on these rules, so two simultaneous requests cannot break them. */
async function translateErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    switch (findDatabaseError(error)?.constraint) {
      case 'users_email_unique':
        throw new RuleViolation('EMAIL_TAKEN', 'Another user already has this email');
      case 'users_customer_id_customers_id_fk':
        throw new RuleViolation('CUSTOMER_NOT_FOUND', 'That customer does not exist');
      default:
        throw error;
    }
  }
}
