import Link from 'next/link';
import { LISTS, LIST_SLUGS } from '@/lib/lists';
import { listSizes } from '@/lib/listData';
import { isAdmin } from '@/lib/role';
import { StaffOnly } from '@/components/StaffOnly';
import { Card, ErrorBox, PageTitle } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function ListsPage() {
  const admin = await isAdmin();
  let sizes: Awaited<ReturnType<typeof listSizes>>;
  try {
    sizes = await listSizes();
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  return (
    <StaffOnly>
      <PageTitle
        title="Lists & Codes"
        subtitle={admin
          ? 'The reference lists and accounting codes the system uses. Add, rename or deactivate items. Every change needs a reason and is kept in the Audit Log.'
          : 'The reference lists and accounting codes the system uses. View only: an Administrator makes changes.'}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LIST_SLUGS.map((slug) => {
          const def = LISTS[slug];
          const s = sizes[slug];
          return (
            <Card key={slug}>
              <h2 className="font-semibold text-primary-900">
                <Link href={`/lists/${slug}`} className="hover:underline">{def.title}</Link>
              </h2>
              <p className="mt-1 text-sm text-slate-600">{def.intro}</p>
              <p className="mt-3 text-sm">
                <strong className="tabular-nums">{s.active}</strong> active
                {s.total > s.active && <>, <span className="tabular-nums">{s.total - s.active}</span> inactive</>}
              </p>
              <Link href={`/lists/${slug}`} className="mt-2 inline-block text-sm text-primary-700 hover:underline">
                {admin ? 'View and change' : 'View'}
              </Link>
            </Card>
          );
        })}
      </div>
    </StaffOnly>
  );
}
