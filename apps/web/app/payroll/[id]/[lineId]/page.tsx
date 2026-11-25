import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/supabase';
import { buildPayslip } from '@/lib/payslip';
import { dateTimeGmt } from '@/lib/format';
import { StaffOnly } from '@/components/StaffOnly';
import { PayslipButtons, type SavedFile } from '@/components/PayslipButtons';
import { PayslipView } from '@/components/PayslipView';
import { PrintButton } from '@/components/PrintButton';
import { Card, ErrorBox } from '@/components/ui';

export const dynamic = 'force-dynamic';

// The staff view of a payslip: the payslip itself, the three buttons (Save in system, Download PDF, Send email) and Print.
export default async function PayslipPage({ params }: { params: Promise<{ id: string; lineId: string }> }) {
  const { id, lineId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(lineId)) notFound();

  let p, files: (SavedFile & { size_bytes: number })[];
  try {
    p = await buildPayslip(lineId);
    const { data, error } = await db().from('payslip_files').select('id, created_at, created_by, size_bytes')
      .eq('payslip_id', lineId).order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    files = data ?? [];
  } catch (e) {
    return <ErrorBox message={(e as Error).message} />;
  }
  if (!p || p.runId !== id) notFound();

  return (
    <StaffOnly>
      <p className="no-print mb-2 text-sm"><Link href={`/payroll/${p.runId}`} className="text-primary-700 hover:underline">&larr; Back to the run</Link></p>
      <PayslipView p={p} />

      <div className="no-print mx-auto mt-4 max-w-2xl space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <PayslipButtons lineId={p.lineId} name={p.employee.name} draft={p.draft} email={p.employee.email} lastSaved={files[0] ?? null} />
          <div className="mt-2"><PrintButton /></div>
        </div>
        {files.length > 0 && (
          <Card>
            <h2 className="mb-2 text-sm font-semibold text-primary-900">Saved in the system</h2>
            <ul className="space-y-1 text-sm">
              {files.map((f) => (
                <li key={f.id} className="flex flex-wrap justify-between gap-2">
                  <span>{dateTimeGmt(f.created_at)} by {f.created_by} <span className="text-xs text-slate-500">({Math.ceil(f.size_bytes / 1024)} KB)</span></span>
                  <a href={`/api/payslips/files/${f.id}`} className="text-primary-700 hover:underline">Open saved copy</a>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </StaffOnly>
  );
}
