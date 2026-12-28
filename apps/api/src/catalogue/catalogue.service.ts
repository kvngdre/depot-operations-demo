import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, notInArray, type SQL } from 'drizzle-orm';
import type { AuditAction } from '../audit/audit-actions';
import { AuditService } from '../audit/audit.service';
import { RuleViolation } from '../common/api-error';
import { explainConstraints } from '../common/constraint-errors';
import type { Database, Transaction } from '../db/client';
import { DB } from '../db/database.module';
import { readCommitted } from '../db/read-committed';
import { bays, products, tanks, trucks, truckVisits } from '../db/schema';
import { bookLitres, reservedLitres, shortageLitres, StockService } from '../stock/stock.service';
import type {
  BayResponse,
  CreateProductRequest,
  CreateTankRequest,
  CreateTruckRequest,
  ProductResponse,
  TankResponse,
  TruckResponse,
  UpdateProductRequest,
  UpdateTankRequest,
  UpdateTruckRequest,
} from './catalogue.dto';

const productColumns = {
  id: products.id,
  code: products.code,
  name: products.name,
  active: products.active,
};
const truckColumns = {
  id: trucks.id,
  registration: trucks.registration,
  haulier: trucks.haulier,
  capacityLitres: trucks.capacityLitres,
  active: trucks.active,
};

const TAKEN: Parameters<typeof explainConstraints>[0] = {
  products_code_unique: ['CODE_TAKEN', 'Another product has this code'],
  tanks_code_unique: ['CODE_TAKEN', 'Another tank has this code'],
  trucks_registration_unique: ['CODE_TAKEN', 'Another truck has this registration'],
  tanks_product_id_products_id_fk: ['PRODUCT_NOT_FOUND', 'That product does not exist'],
};

/** Nothing here is ever deleted, only marked as not in use, because past records refer to it. */
@Injectable()
export class CatalogueService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly stock: StockService,
  ) {}

  products(): Promise<ProductResponse[]> {
    return this.db.select(productColumns).from(products).orderBy(asc(products.code));
  }

  createProduct(actorId: string, request: CreateProductRequest): Promise<ProductResponse> {
    return this.write(async (tx) => {
      const [row] = await tx.insert(products).values(request).returning(productColumns);
      await this.record(tx, actorId, 'product.created', row!.id, undefined, { ...request });
      return row!;
    });
  }

  updateProduct(actorId: string, id: string, request: UpdateProductRequest) {
    return this.write(async (tx) => {
      const [current] = await tx
        .select(productColumns)
        .from(products)
        .where(eq(products.id, id))
        .for('no key update');
      if (!current) throw new NotFoundException('Product not found');
      const change = difference(current, request);
      if (!change) return current;
      const [row] = await tx
        .update(products)
        .set(change.after)
        .where(eq(products.id, id))
        .returning(productColumns);
      await this.record(tx, actorId, 'product.updated', id, change.before, change.after);
      return row!;
    });
  }

  async tanks(where?: SQL): Promise<TankResponse[]> {
    const rows = await this.db
      .select({
        id: tanks.id,
        code: tanks.code,
        productId: tanks.productId,
        product: products.code,
        capacityLitres: tanks.capacityLitres,
        toleranceLitres: tanks.toleranceLitres,
        active: tanks.active,
        bookLitres,
        reservedLitres,
        shortageLitres,
      })
      .from(tanks)
      .innerJoin(products, eq(products.id, tanks.productId))
      .where(where)
      .orderBy(asc(tanks.code));
    return rows.map((row) => ({
      ...row,
      availableLitres: row.bookLitres - row.reservedLitres - row.shortageLitres,
    }));
  }

  async createTank(actorId: string, request: CreateTankRequest): Promise<TankResponse> {
    const id = await this.write(async (tx) => {
      const [row] = await tx.insert(tanks).values(request).returning();
      const [product] = await tx.select().from(products).where(eq(products.id, request.productId));
      await this.record(tx, actorId, 'tank.created', row!.id, undefined, {
        code: request.code,
        product: product!.code,
        capacityLitres: request.capacityLitres,
        toleranceLitres: request.toleranceLitres,
      });
      return row!.id;
    });
    return (await this.tanks(eq(tanks.id, id)))[0]!;
  }

  async updateTank(actorId: string, id: string, request: UpdateTankRequest) {
    await explainConstraints(TAKEN, () =>
      readCommitted(this.db, async (tx) => {
        const current = await this.stock.lockTank(tx, id);
        const change = difference(current, request);
        if (!change) return;
        const { capacityLitres, active } = change.after;
        if (capacityLitres !== undefined && (await this.stock.bookStock(tx, id)) > capacityLitres) {
          throw new RuleViolation('CAPACITY_BELOW_STOCK', 'The tank holds more than that now.');
        }
        if (active === false) await this.requireUnused(tx, eq(truckVisits.tankId, id), 'tank');
        await tx.update(tanks).set(change.after).where(eq(tanks.id, id));
        await this.record(tx, actorId, 'tank.updated', id, change.before, change.after);
      }),
    );
    return (await this.tanks(eq(tanks.id, id)))[0]!;
  }

  trucks(): Promise<TruckResponse[]> {
    return this.db.select(truckColumns).from(trucks).orderBy(asc(trucks.registration));
  }

  createTruck(actorId: string, request: CreateTruckRequest): Promise<TruckResponse> {
    return this.write(async (tx) => {
      const [row] = await tx.insert(trucks).values(request).returning(truckColumns);
      await this.record(tx, actorId, 'truck.created', row!.id, undefined, { ...request });
      return row!;
    });
  }

  updateTruck(actorId: string, id: string, request: UpdateTruckRequest): Promise<TruckResponse> {
    return this.write(async (tx) => {
      const [current] = await tx
        .select(truckColumns)
        .from(trucks)
        .where(eq(trucks.id, id))
        .for('no key update');
      if (!current) throw new NotFoundException('Truck not found');
      const change = difference(current, request);
      if (!change) return current;
      // Its bookings were checked against the old capacity.
      if (change.after.capacityLitres !== undefined || change.after.active === false) {
        await this.requireUnused(tx, eq(truckVisits.truckId, id), 'truck');
      }
      const [row] = await tx
        .update(trucks)
        .set(change.after)
        .where(eq(trucks.id, id))
        .returning(truckColumns);
      await this.record(tx, actorId, 'truck.updated', id, change.before, change.after);
      return row!;
    });
  }

  bays(): Promise<BayResponse[]> {
    return this.db
      .select({ id: bays.id, code: bays.code, active: bays.active })
      .from(bays)
      .orderBy(asc(bays.code));
  }

  /** Scheduling locks the same truck and tank rows, so a new visit cannot appear after this check. */
  private async requireUnused(tx: Transaction, uses: SQL, name: string): Promise<void> {
    const [visit] = await tx
      .select({ id: truckVisits.id })
      .from(truckVisits)
      .where(and(uses, notInArray(truckVisits.status, ['DISPATCHED', 'CANCELLED'])))
      .limit(1);
    if (visit) throw new RuleViolation('IN_USE', `This ${name} has a visit that is not finished.`);
  }

  private write<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return explainConstraints(TAKEN, () => this.db.transaction(work));
  }

  private record(
    tx: Transaction,
    actorId: string,
    action: Extract<AuditAction, `${'product' | 'tank' | 'truck'}.${'created' | 'updated'}`>,
    entityId: string,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
  ): Promise<void> {
    const entityType = action.split('.')[0] as 'product' | 'tank' | 'truck';
    return this.audit.record(tx, { actorId, action, entityType, entityId, before, after });
  }
}

/** The requested fields that really differ, with their old and new values. */
function difference<T extends object, R extends Partial<T>>(current: T, request: R) {
  const keys = (Object.keys(request) as (keyof R & keyof T)[]).filter(
    (key) => request[key] !== undefined && request[key] !== (current[key] as unknown),
  );
  if (keys.length === 0) return undefined;
  const pick = (source: object) =>
    Object.fromEntries(keys.map((key) => [key, (source as Record<PropertyKey, unknown>)[key]]));
  return { before: pick(current), after: pick(request) as Partial<R> };
}
