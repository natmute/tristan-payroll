import Link from 'next/link';
import { notFound } from 'next/navigation';
import { KIND_LABELS, LISTS, isListSlug, showValue } from '@/lib/lists';
import { loadList, loadRefOptions, type ListRow } from '@/lib/listData';
import type { RefOptions } from '@/lib/lists';
import { isAdmin } from '@/lib/role';
import { StaffOnly } from '@/components/StaffOnly';
import { ActionForm } from '@/components/ActionForm';
import { Card, Chip, EmptyState, ErrorBox, PageTitle, Td, Th } from '@/components/ui';
import { ListFields, ReasonField } from '../ListFields';
import { saveListRow } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ListPage({ params }: { params: Promise<{ list: string }> }) {
  const { list } = await params;
  if (!isListSlug(list)) notFound();
  const def = LISTS[list];
  const admin = await isAdmin();
  let rows: ListRow[];
  let refOptions: RefOptions;
  try {
    [rows, refOptions] = await Promise.all([loadList(def), loadRefOptions(def)]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  const columns = def.fields.filter((f) => f.column);
  const showKind = def.readOnly?.includes('kind');
  const showCode = def.slug === 'pay-grades';

  return (
    <StaffOnly>
      <p className="mb-2 text-sm"><Link href="/lists" className="text-primary-700 hover:underline">&larr; Lists &amp; Codes</Link></p>
      <PageTitle title={def.title} subtitle={def.intro} />
      {!admin && (
        <p className="mb-4 rounded border border-primary-200 bg-primary-50 p-3 text-sm text-primary-900">
          View only. Only an Administrator can change this list.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState>Nothing in this list yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                {showCode && <Th>Code</Th>}
                {columns.map((f) => <Th key={f.name} right={f.kind === 'int'}>{f.label}</Th>)}
                {showKind && <Th>Kind</Th>}
                {def.usage && <Th right>{def.usage.label}</Th>}
                <Th>Status</Th>
                {admin && <Th><span className="sr-only">Change</span></Th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className={r.active ? '' : 'bg-slate-50 text-slate-500'}>
                  {showCode && <Td className="font-medium">{String(r.code)}</Td>}
                  {columns.map((f, i) => (
                    <Td key={f.name} right={f.kind === 'int'} className={`${i === 0 && !showCode ? 'font-medium' : ''} ${f.name.endsWith('code') ? 'whitespace-nowrap' : ''}`}>{showValue(f, r[f.name], refOptions)}</Td>
                  ))}
                  {showKind && (
                    <Td>
                      {KIND_LABELS[String(r.kind)] ?? String(r.kind)}
                    </Td>
                  )}
                  {def.usage && <Td right>{r.inUse}</Td>}
                  <Td>
                    {r.active ? <Chip tone="green">Active</Chip> : <Chip>Inactive</Chip>}{' '}
                    {r.engine_key ? <Chip tone="blue">Used by the payroll engine</Chip> : null}
                  </Td>
                  {admin && (
                    <Td><Link href={`/lists/${def.slug}/${r.id}`} className="text-primary-700 hover:underline">Change<span className="sr-only"> {def.label(r)}</span></Link></Td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {admin && (
        <Card className="mt-6">
          <h2 id="add" className="mb-3 font-semibold text-primary-900">Add a {def.singular}</h2>
          {def.slug === 'deduction-types' && (
            <p className="mb-3 text-sm text-slate-600">
              A new deduction type is a recurring one, picked per employee. Deductions the system calculates (tax, pension and so on)
              are set in Tax &amp; Deduction Settings.
            </p>
          )}
          <ActionForm action={saveListRow.bind(null, def.slug, null)} submitLabel={`Add ${def.singular}`} resetOnSuccess
            successMessage={`Added. It is in the list above, and the change is in the Audit Log.`}>
            <ListFields def={def} prefix="add" refOptions={refOptions} />
            <ReasonField prefix="add" />
          </ActionForm>
        </Card>
      )}
    </StaffOnly>
  );
}
