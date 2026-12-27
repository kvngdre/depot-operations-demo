import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { MovementList } from '@/components/movement-list';
import { Details, Section } from '@/components/section';
import { ReconciliationBadge } from '@/components/status';
import { Variance } from '@/components/variance';
import { callApi, getJson, requireUser } from '@/lib/api';
import type { ReconciliationDetail, ReconciliationPage } from '@/lib/api-types';
import { formatDateTime, formatLitres } from '@/lib/format';
import { explainStatus, inWords, reconciliationActions, sumLines } from '@/lib/reconciliation';
import { CloseForm, ReplaceForm } from '../forms';

export const metadata: Metadata = { title: 'Reconciliation' };

export default async function ReconciliationPeriodPage({
  params,
}: PageProps<'/reconciliation/[id]'>) {
  const { role } = await requireUser();
  if (role === 'CUSTOMER') notFound();
  const row = await getPeriod((await params).id);
  const isLatest = role === 'OPERATIONS' && (await latestDip(row.tankId)) === row.id;
  const actions = reconciliationActions(role, row.status, isLatest);

  return (
    <>
      <Link href="/reconciliation" className="link inline-flex min-h-11 items-center">
        Reconciliation
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {row.tank}, dipped {formatDateTime(row.dippedAt)}
        </h1>
        <ReconciliationBadge status={row.status} />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Section title="How the figures add up">
            <p className="text-slate-700">{inWords(row)}</p>
            <Sum row={row} />
          </Section>
          <details className="card px-4 sm:px-6">
            <summary className="cursor-pointer py-4 font-medium text-sky-800">
              The entries behind this sum ({row.movements.length})
            </summary>
            {row.movements.length === 0 ? (
              <p className="pb-4 text-slate-700">Nothing went in or out during this period.</p>
            ) : (
              <MovementList items={row.movements} />
            )}
          </details>
          {row.lateEntries.length > 0 && (
            <Section title="Entered after this dip">
              <p className="text-slate-700">
                These happened before the dip but were entered later. The dip had already measured
                them, so they add up to zero and the figures above do not change.
              </p>
              <MovementList items={row.lateEntries} />
            </Section>
          )}
        </div>

        <div className="space-y-6">
          <Section title={row.status === 'OPEN' ? 'What happens next' : 'Outcome'}>
            <p className="text-slate-700">{explainStatus(row)}</p>
            {row.status === 'OPEN' && (
              <p className="mt-2 text-slate-700">
                Whoever recorded the dip cannot approve it. Until it is closed, a shortage is held
                back from the stock that can be loaded.
              </p>
            )}
            {row.replacedById && (
              <Link href={`/reconciliation/${row.replacedById}`} className="link mt-3 inline-block">
                See the new reading
              </Link>
            )}
            {row.replacesId && (
              <Link href={`/reconciliation/${row.replacesId}`} className="link mt-3 inline-block">
                See the reading it replaced
              </Link>
            )}
            <CloseForm id={row.id} actions={actions} />
          </Section>
          <Section title="Record">
            <Details
              rows={[
                ['Dip taken', formatDateTime(row.dippedAt)],
                ['Entered', formatDateTime(row.recordedAt)],
                ['Dipped by', row.dippedBy],
                ...(row.replacementReason
                  ? ([['Dipped again because', row.replacementReason]] as const)
                  : []),
                ...(row.closedAt ? ([['Closed', formatDateTime(row.closedAt)]] as const) : []),
                ...(row.closedBy ? ([['Closed by', row.closedBy]] as const) : []),
                ...(row.reason ? ([['Reason', row.reason]] as const) : []),
              ]}
            />
            <p className="mt-4 text-sm text-slate-600">Times are Africa/Lagos.</p>
          </Section>
          {row.corrections.length > 0 && (
            <Section title="Change to stock">
              <MovementList items={row.corrections} />
            </Section>
          )}
          {actions.includes('replace') && <ReplaceForm id={row.id} />}
        </div>
      </div>
    </>
  );
}

function Sum({ row }: { row: ReconciliationDetail }) {
  return (
    <table className="mt-4 w-full">
      <caption className="sr-only">Reconciliation sum for {row.tank}, in litres</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Step</th>
          <th scope="col">Litres</th>
        </tr>
      </thead>
      <tbody>
        {sumLines(row).map((line) => (
          <tr
            key={line.label}
            className={line.result ? 'border-t-2 border-slate-800 font-semibold' : ''}
          >
            <th scope="row" className="py-2 pr-4 text-left font-[inherit]">
              {line.label}
              <span className="block text-sm font-normal text-slate-600">{line.hint}</span>
            </th>
            <td className="py-2 text-right align-top tabular-nums">{line.amount}</td>
          </tr>
        ))}
        <tr className="border-t-2 border-slate-800">
          <th scope="row" className="py-3 pr-4 text-left font-semibold">
            Variance
            <span className="block text-sm font-normal text-slate-600">
              Measured minus expected. Up to {formatLitres(row.toleranceLitres)} either way is
              allowed.
            </span>
          </th>
          <td className="py-3 text-right align-top">
            <Variance litres={row.varianceLitres} />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

async function getPeriod(id: string): Promise<ReconciliationDetail> {
  const response = await callApi(`/reconciliations/${encodeURIComponent(id)}`);
  if (response.status === 401) redirect('/login');
  if (response.status === 400 || response.status === 404) notFound();
  if (!response.ok) throw new Error(`Reconciliation failed with status ${response.status}`);
  return (await response.json()) as ReconciliationDetail;
}

/** Only this one can be replaced, because later periods open at its volume. */
async function latestDip(tankId: string): Promise<string | undefined> {
  const page = await getJson<ReconciliationPage>(`/reconciliations?tankId=${tankId}&limit=20`);
  return page.items.find((item) => item.status !== 'REPLACED')?.id;
}
