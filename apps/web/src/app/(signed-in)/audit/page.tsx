import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { callApi, getJson, requireUser } from '@/lib/api';
import type { AuditEntry, AuditPage, UserResponse } from '@/lib/api-types';
import { formatDateTime, humanise, lagosDayStart } from '@/lib/format';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from './options';

export const metadata: Metadata = { title: 'Audit log' };

const FILTERS = ['action', 'entityType', 'actorId', 'from', 'to'] as const;
type Filters = Partial<Record<(typeof FILTERS)[number] | 'cursor', string>>;

export default async function AuditLogPage({ searchParams }: PageProps<'/audit'>) {
  // The API refuses other roles anyway. This shows them a clear page instead of an error.
  if ((await requireUser()).role !== 'ADMIN') notFound();

  const filters = readFilters(await searchParams);
  const [response, users] = await Promise.all([
    callApi(`/audit-log?${toApiQuery(filters)}`),
    getJson<UserResponse[]>('/users'),
  ]);
  // A 400 means the address was edited by hand, so the filters can simply be corrected.
  if (!response.ok && response.status !== 400) {
    throw new Error(`Audit log failed with status ${response.status}`);
  }
  const page = response.ok ? ((await response.json()) as AuditPage) : undefined;
  const filtered = FILTERS.some((name) => filters[name]);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Audit log</h1>
      <p className="mt-2 text-slate-700">
        Who changed what, and when. Entries cannot be edited or deleted. Times are in Lagos.
      </p>

      <FilterForm filters={filters} users={users} filtered={filtered} />

      {!page && <Notice>These filters are not valid. Clear them and try again.</Notice>}
      {page?.items.length === 0 && (
        <Notice>
          {filtered ? 'No entries match these filters.' : 'Nothing has been recorded yet.'}
        </Notice>
      )}
      {page && page.items.length > 0 && (
        <ol className="mt-6 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {page.items.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ol>
      )}

      <nav aria-label="Pages" className="mt-6 flex gap-3">
        {filters.cursor && (
          <Link href={pageHref({ ...filters, cursor: undefined })} className="button-secondary">
            Back to newest
          </Link>
        )}
        {page?.nextCursor && (
          <Link
            href={pageHref({ ...filters, cursor: String(page.nextCursor) })}
            className="button-secondary"
          >
            Older entries
          </Link>
        )}
      </nav>
    </>
  );
}

function FilterForm(props: { filters: Filters; users: UserResponse[]; filtered: boolean }) {
  const { filters, users, filtered } = props;
  return (
    // A plain GET form keeps the filters in the address, so a view can be bookmarked or shared.
    // The key resets the fields when "Clear filters" changes the address.
    <form
      key={JSON.stringify(filters)}
      action="/audit"
      className="mt-6 grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-white p-4 text-sm font-medium lg:grid-cols-5"
    >
      <label className="col-span-2 lg:col-span-1">
        Action
        <select name="action" defaultValue={filters.action ?? ''} className="field mt-1">
          <option value="">Any</option>
          {AUDIT_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {humanise(action)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Record
        <select name="entityType" defaultValue={filters.entityType ?? ''} className="field mt-1">
          <option value="">Any</option>
          {AUDIT_ENTITY_TYPES.map((type) => (
            <option key={type} value={type}>
              {humanise(type)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Person
        <select name="actorId" defaultValue={filters.actorId ?? ''} className="field mt-1">
          <option value="">Anyone</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        From
        <input type="date" name="from" defaultValue={filters.from} className="field mt-1" />
      </label>
      <label>
        To
        <input type="date" name="to" defaultValue={filters.to} className="field mt-1" />
      </label>
      <div className="col-span-2 flex flex-wrap gap-3 lg:col-span-5">
        <button className="button-primary">Apply filters</button>
        {filtered && (
          <Link href="/audit" className="button-secondary">
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}

function Entry({ entry }: { entry: AuditEntry }) {
  return (
    <li className="grid gap-x-6 gap-y-2 p-4 md:grid-cols-[11rem_1fr_1.5fr]">
      <div className="text-sm text-slate-600">
        <time dateTime={entry.occurredAt}>{formatDateTime(entry.occurredAt)}</time>
        <div>{entry.actor ? entry.actor.name : 'System'}</div>
      </div>
      <div>
        <div className="font-medium">{humanise(entry.action)}</div>
        <div className="text-sm text-slate-600">
          {humanise(entry.entityType)} <span title={entry.entityId}>{shortId(entry.entityId)}</span>
        </div>
      </div>
      <Changes before={entry.before} after={entry.after} />
    </li>
  );
}

function Changes({ before, after }: Pick<AuditEntry, 'before' | 'after'>) {
  const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return (
    <dl className="space-y-1 text-sm">
      {fields.map((field) => (
        <div key={field} className="flex flex-wrap gap-x-2">
          <dt className="text-slate-600">{humanise(field)}:</dt>
          <dd className="min-w-0">
            {before && field in before && (
              <>
                <span className="text-slate-600">{show(field, before[field])}</span>
                <span aria-hidden="true"> → </span>
                <span className="sr-only"> changed to </span>
              </>
            )}
            <span className="font-medium">{show(field, after?.[field])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 rounded-lg border border-slate-200 bg-white p-8 text-center text-slate-700">
      {children}
    </p>
  );
}

/** Only these hold fixed codes. Anything else may be typed by a person, so it is shown exactly. */
const CODE_FIELDS = ['status', 'role', 'type'];

function show(field: string, value: unknown): string {
  if (value === null || value === undefined) return 'none';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number') return value.toLocaleString('en-GB');
  if (typeof value !== 'string') return JSON.stringify(value);
  if (field === 'slotStart') return formatDateTime(value);
  return CODE_FIELDS.includes(field) ? humanise(value) : value;
}

const shortId = (id: string) => (id.length > 12 ? id.slice(0, 8) : `#${id}`);

function readFilters(params: Record<string, string | string[] | undefined>): Filters {
  const filters: Filters = {};
  for (const name of [...FILTERS, 'cursor'] as const) {
    const value = params[name];
    if (typeof value === 'string' && value) filters[name] = value;
  }
  return filters;
}

function toApiQuery({ from, to, ...rest }: Filters): URLSearchParams {
  const query = new URLSearchParams(rest);
  // An unreadable date is passed on as it is, so the API rejects it.
  if (from) query.set('from', lagosDayStart(from) ?? from);
  // The API stops before `to`, and people expect the last day to be included.
  if (to) query.set('to', lagosDayStart(to, 1) ?? to);
  return query;
}

function pageHref(filters: Filters): string {
  const entries = Object.entries(filters).filter((entry): entry is [string, string] => !!entry[1]);
  return `/audit?${new URLSearchParams(entries)}`;
}
