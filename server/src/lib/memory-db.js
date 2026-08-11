/**
 * RoleGate — in-memory data driver.
 *
 * PostgreSQL through Prisma is the production database; this file is a small
 * stand-in that speaks the subset of the Prisma client API the services use.
 * It exists for two reasons:
 *
 *   1. The integration suite (`npm test`) drives the real Express app over real
 *      HTTP and asserts on real status codes. Every authorization decision under
 *      test is made by the same middleware production runs — only the storage
 *      underneath is swapped, so the tests need no database to prove that an
 *      Editor calling an admin endpoint gets a 403.
 *   2. `npm run dev:memory` boots a fully working RoleGate with seeded demo
 *      accounts and zero setup, which is useful for a reviewer who wants to
 *      click through the app before provisioning Postgres.
 *
 * It is never used in production: `DB_DRIVER` defaults to `postgres`, and the
 * deployment configs never set it to anything else.
 */
import crypto from 'node:crypto';

const now = () => new Date();
const copy = (value) => (value === undefined ? undefined : structuredClone(value));

class DriverError extends Error {
  constructor(code, message, meta) {
    super(message);
    this.code = code;
    this.meta = meta;
  }
}

/* ------------------------------------------------------------------ matching */

function matchValue(actual, condition) {
  if (condition === null) return actual === null || actual === undefined;
  if (condition instanceof Date) return actual instanceof Date && actual.getTime() === condition.getTime();

  if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
    for (const [operator, operand] of Object.entries(condition)) {
      switch (operator) {
        case 'mode':
          break;
        case 'equals':
          if (!matchValue(actual, operand)) return false;
          break;
        case 'not':
          if (matchValue(actual, operand)) return false;
          break;
        case 'in':
          if (!operand.includes(actual)) return false;
          break;
        case 'notIn':
          if (operand.includes(actual)) return false;
          break;
        case 'contains': {
          const haystack = String(actual ?? '');
          const needle = String(operand);
          const hit =
            condition.mode === 'insensitive'
              ? haystack.toLowerCase().includes(needle.toLowerCase())
              : haystack.includes(needle);
          if (!hit) return false;
          break;
        }
        case 'lt':
          if (!(actual < operand)) return false;
          break;
        case 'lte':
          if (!(actual <= operand)) return false;
          break;
        case 'gt':
          if (!(actual > operand)) return false;
          break;
        case 'gte':
          if (!(actual >= operand)) return false;
          break;
        default:
          throw new DriverError('UNSUPPORTED', `memory driver: unsupported operator "${operator}"`);
      }
    }
    return true;
  }

  return actual === condition;
}

function matchWhere(row, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, condition]) => {
    if (condition === undefined) return true;
    if (key === 'AND') return [].concat(condition).every((clause) => matchWhere(row, clause));
    if (key === 'OR') return [].concat(condition).some((clause) => matchWhere(row, clause));
    if (key === 'NOT') return ![].concat(condition).some((clause) => matchWhere(row, clause));
    return matchValue(row[key], condition);
  });
}

function compare(a, b) {
  if (a === b) return 0;
  if (a === null || a === undefined) return -1;
  if (b === null || b === undefined) return 1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b);
  return a < b ? -1 : 1;
}

function applyOrder(rows, orderBy) {
  if (!orderBy) return rows;
  const clauses = [].concat(orderBy);
  return [...rows].sort((left, right) => {
    for (const clause of clauses) {
      const [field, direction] = Object.entries(clause)[0];
      const result = compare(left[field], right[field]);
      if (result !== 0) return direction === 'desc' ? -result : result;
    }
    return 0;
  });
}

/* ---------------------------------------------------------------- projection */

function projectRelation(relationRows, selection) {
  if (Array.isArray(relationRows)) return relationRows.map((row) => project(row, selection));
  if (!relationRows) return null;
  return project(relationRows, selection);
}

function project(row, selection) {
  if (!row) return null;
  if (!selection) return copy(row);

  const { select, include } = selection;
  const spec = select ?? selection;
  const out = include ? copy(row) : {};

  for (const [field, value] of Object.entries(include ?? spec)) {
    if (value === false || value === undefined) continue;
    const resolved = row[field];
    if (value === true) {
      out[field] = copy(resolved);
    } else if (typeof value === 'object') {
      out[field] = projectRelation(resolved, value);
    }
  }
  return out;
}

/* -------------------------------------------------------------------- models */

class Collection {
  constructor(name, { defaults = () => ({}), uniques = [], hydrate = () => ({}), onDelete }) {
    this.name = name;
    this.rows = new Map();
    this.defaults = defaults;
    this.uniques = uniques;
    this.hydrate = hydrate;
    this.onDelete = onDelete;
  }

  all() {
    return [...this.rows.values()];
  }

  /** Row plus its resolved relations, ready for projection. */
  view(row) {
    return row ? { ...row, ...this.hydrate(row) } : null;
  }

  assertUnique(data, ignoreId) {
    for (const field of this.uniques) {
      if (data[field] === undefined) continue;
      const clash = this.all().find((row) => row[field] === data[field] && row.id !== ignoreId);
      if (clash) {
        throw new DriverError('P2002', `Unique constraint failed on ${field}`, { target: [field] });
      }
    }
  }

  create({ data, select, include }) {
    this.assertUnique(data);
    const row = {
      id: data.id ?? crypto.randomUUID(),
      createdAt: now(),
      updatedAt: now(),
      ...this.defaults(),
      ...data,
    };
    this.rows.set(row.id, row);
    return project(this.view(row), select ? { select } : include ? { include } : undefined);
  }

  createMany({ data }) {
    const list = [].concat(data);
    list.forEach((entry) => this.create({ data: entry }));
    return { count: list.length };
  }

  findFirstRaw(where) {
    return this.all().find((row) => matchWhere(row, where)) ?? null;
  }

  findUnique({ where, select, include }) {
    const row = this.findFirstRaw(where);
    return row ? project(this.view(row), select ? { select } : include ? { include } : undefined) : null;
  }

  findFirst(args = {}) {
    const { where, select, include, orderBy } = args;
    const matches = applyOrder(this.all().filter((row) => matchWhere(row, where)), orderBy);
    const row = matches[0];
    return row ? project(this.view(row), select ? { select } : include ? { include } : undefined) : null;
  }

  findMany(args = {}) {
    const { where, orderBy, skip = 0, take, select, include } = args;
    let rows = applyOrder(this.all().filter((row) => matchWhere(row, where)), orderBy);
    rows = rows.slice(skip, take === undefined ? undefined : skip + take);
    return rows.map((row) =>
      project(this.view(row), select ? { select } : include ? { include } : undefined),
    );
  }

  count(args = {}) {
    return this.all().filter((row) => matchWhere(row, args.where)).length;
  }

  applyData(row, data) {
    const next = { ...row };
    for (const [field, value] of Object.entries(data)) {
      if (value && typeof value === 'object' && !(value instanceof Date) && 'increment' in value) {
        next[field] = (next[field] ?? 0) + value.increment;
      } else if (value && typeof value === 'object' && !(value instanceof Date) && 'decrement' in value) {
        next[field] = (next[field] ?? 0) - value.decrement;
      } else {
        next[field] = value;
      }
    }
    next.updatedAt = now();
    return next;
  }

  update({ where, data, select, include }) {
    const row = this.findFirstRaw(where);
    if (!row) throw new DriverError('P2025', 'Record to update not found.');
    this.assertUnique(data, row.id);
    const next = this.applyData(row, data);
    this.rows.set(next.id, next);
    return project(this.view(next), select ? { select } : include ? { include } : undefined);
  }

  updateMany({ where, data }) {
    const matches = this.all().filter((row) => matchWhere(row, where));
    matches.forEach((row) => this.rows.set(row.id, this.applyData(row, data)));
    return { count: matches.length };
  }

  upsert({ where, create, update, select }) {
    const row = this.findFirstRaw(where);
    if (row) return this.update({ where: { id: row.id }, data: update, select });
    return this.create({ data: { ...where, ...create }, select });
  }

  delete({ where, select }) {
    const row = this.findFirstRaw(where);
    if (!row) throw new DriverError('P2025', 'Record to delete does not exist.');
    this.rows.delete(row.id);
    this.onDelete?.(row);
    return project(this.view(row), select ? { select } : undefined);
  }

  deleteMany({ where } = {}) {
    const matches = this.all().filter((row) => matchWhere(row, where));
    matches.forEach((row) => {
      this.rows.delete(row.id);
      this.onDelete?.(row);
    });
    return { count: matches.length };
  }

  groupBy({ by }) {
    const buckets = new Map();
    for (const row of this.all()) {
      const key = by.map((field) => row[field]).join('\u0000');
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
    return [...buckets.entries()].map(([key, total]) => {
      const parts = key.split('\u0000');
      return {
        ...Object.fromEntries(by.map((field, index) => [field, parts[index]])),
        _count: { _all: total },
      };
    });
  }
}

/* -------------------------------------------------------------------- client */

export function createMemoryClient() {
  const user = new Collection('user', {
    uniques: ['email'],
    defaults: () => ({
      role: 'VIEWER',
      status: 'ACTIVE',
      tokenVersion: 0,
      lastLoginAt: null,
    }),
    hydrate: (row) => ({
      _count: { documents: document.all().filter((doc) => doc.ownerId === row.id).length },
      documents: document.all().filter((doc) => doc.ownerId === row.id),
    }),
    onDelete: (row) => {
      // Mirrors the schema's onDelete rules: cascade the owned rows, null the
      // audit references so history survives the account.
      session.deleteMany({ where: { userId: row.id } });
      document.deleteMany({ where: { ownerId: row.id } });
      auditLog.updateMany({ where: { actorId: row.id }, data: { actorId: null } });
      auditLog.updateMany({ where: { targetId: row.id }, data: { targetId: null } });
    },
  });

  const session = new Collection('session', {
    uniques: ['tokenHash'],
    defaults: () => ({ revokedAt: null, userAgent: null, ip: null }),
    hydrate: (row) => ({ user: user.findFirstRaw({ id: row.userId }) }),
  });

  const document = new Collection('document', {
    hydrate: (row) => ({ owner: user.findFirstRaw({ id: row.ownerId }) }),
  });

  const auditLog = new Collection('auditLog', {
    defaults: () => ({ actorId: null, targetId: null, detail: null, ip: null }),
    hydrate: (row) => ({
      actor: row.actorId ? user.findFirstRaw({ id: row.actorId }) : null,
      target: row.targetId ? user.findFirstRaw({ id: row.targetId }) : null,
    }),
  });

  const client = {
    user,
    session,
    document,
    auditLog,
    /**
     * Array form resolves the already-started operations; callback form hands the
     * same client back. The driver is single-threaded and synchronous underneath,
     * so an interactive transaction cannot interleave.
     */
    $transaction: async (input) =>
      typeof input === 'function' ? input(client) : Promise.all(input),
    $disconnect: async () => {},
    $reset: () => {
      [user, session, document, auditLog].forEach((collection) => collection.rows.clear());
    },
    $driver: 'memory',
  };

  return client;
}
