import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client';
import { DB } from '../db/database.module';
import { auditLog, users } from '../db/schema';
import { announce } from '../live/announcements';
import type { AuditAction, AuditEntityType } from './audit-actions';
import type { AuditPage, AuditQuery } from './audit.dto';

interface AuditRecord {
  actorId: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Takes the caller's transaction, so the entry and the change it describes are saved together or
   * not at all. Passing the plain database is a compile error. Open pages are told of the change too.
   */
  async record(tx: Transaction, entry: AuditRecord): Promise<void> {
    await tx.insert(auditLog).values(entry);
    await announce(tx, entry.entityType, entry.entityId);
  }

  /** Newest first. Pages by id, so entries added while someone is reading cannot shift the pages. */
  async list(query: AuditQuery): Promise<AuditPage> {
    const { action, entityType, entityId, actorId, from, to, cursor, limit } = query;
    const rows = await this.db
      .select({
        id: auditLog.id,
        occurredAt: auditLog.occurredAt,
        actor: { id: users.id, name: users.name, role: users.role },
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        before: auditLog.before,
        after: auditLog.after,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorId))
      .where(
        and(
          action && eq(auditLog.action, action),
          entityType && eq(auditLog.entityType, entityType),
          entityId ? eq(auditLog.entityId, entityId) : undefined,
          actorId ? eq(auditLog.actorId, actorId) : undefined,
          from && gte(auditLog.occurredAt, from),
          to && lt(auditLog.occurredAt, to),
          cursor ? lt(auditLog.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(auditLog.id))
      // One extra row shows whether another page exists.
      .limit(limit + 1);

    const items = rows.slice(0, limit);
    return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
  }
}
