import Link from 'next/link';
import { notFound } from 'next/navigation';
import { KIND_LABELS, LISTS, cannotDeactivate, isListSlug, mayOfferDelete } from '@/lib/lists';
import { loadListRow, loadRefOptions, type ListRow } from '@/lib/listData';
import type { RefOptions } from '@/lib/lists';
import { AdminOnly } from '@/components/AdminOnly';
import { ActionForm } from '@/components/ActionForm';
import { Card, Chip, ErrorBox, PageTitle } from '@/components/ui';
import { ListFields, ReasonField } from '../../ListFields';
import { deleteListRow, saveListRow, setListRowActive } from '../../actions';

export const dynamic = 'force-dynamic';

export default async function ListItemPage({ params }: { params: Promise<{ list: string; id: string }> }) {
  const { list, id } = await params;
  if (!isListSlug(list)) notFound();
  const def = LISTS[list];
  let row: ListRow | null;
  let refOptions: RefOptions;
  try {
    [row, refOptions] = await Promise.all([loadListRow(def, id), loadRefOptions(def)]);
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  if (!row) notFound();
  const blocked = row.active ? cannotDeactivate(def, row, row.inUse) : null;

  return (
    <AdminOnly>
      <p className="mb-2 text-sm"><Link href={`/lists/${def.slug}`} className="text-primary-700 hover:underline">&larr; {def.title}</Link></p>
      <PageTitle title={def.label(row)} subtitle={`Change this ${def.singular}. Every change needs a reason and is kept in the Audit Log.`} />
      <p className="mb-4 flex flex-wrap gap-2 text-sm">
        {row.active ? <Chip tone="green">Active</Chip> : <Chip>Inactive</Chip>}
        {row.engine_key ? <Chip tone="blue">Used by the payroll engine</Chip> : null}
        {row.kind ? <Chip>{KIND_LABELS[String(row.kind)] ?? String(row.kind)}</Chip> : null}
        {def.usage && <span className="text-slate-600">{def.usage.label}: {row.inUse}</span>}
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 font-semibold text-primary-900">Details</h2>
          {def.slug === 'pay-grades' && <p className="mb-3 text-sm text-slate-600">The code ({String(row.code)}) is made from the band and the level.</p>}
          <ActionForm action={saveListRow.bind(null, def.slug, row.id)} submitLabel="Save changes" cancelHref={`/lists/${def.slug}`}>
            <ListFields def={def} row={row} prefix="edit" refOptions={refOptions} />
            <ReasonField prefix="edit" />
          </ActionForm>
        </Card>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-2 font-semibold text-primary-900">{row.active ? 'Deactivate' : 'Reactivate'}</h2>
            <p className="mb-3 text-sm text-slate-600">{def.deactivateHint}</p>
            {blocked ? (
              <p className="rounded border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">{blocked}</p>
            ) : (
              <ActionForm action={setListRowActive.bind(null, def.slug, row.id, !row.active)} submitLabel={row.active ? 'Deactivate' : 'Reactivate'} compact>
                <ReasonField prefix="active" />
              </ActionForm>
            )}
          </Card>

          <Card>
            <h2 className="mb-2 font-semibold text-primary-900">Delete</h2>
            {mayOfferDelete(row, row.inUse) ? (
              <>
                <p className="mb-3 text-sm text-slate-600">
                  Only for a {def.singular} added by mistake. Nothing uses it yet. If it has been on a payslip, it cannot be deleted; deactivate it instead.
                </p>
                <ActionForm action={deleteListRow.bind(null, def.slug, row.id)} submitLabel={`Delete ${def.singular}`} compact>
                  <ReasonField prefix="delete" />
                </ActionForm>
              </>
            ) : (
              <p className="text-sm text-slate-600">
                {row.engine_key ? 'The payroll engine relies on it, so it is never deleted.' : 'It has been used, so it is never deleted. Deactivate it instead.'}
              </p>
            )}
          </Card>
        </div>
      </div>
    </AdminOnly>
  );
}
