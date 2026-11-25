import { logAction } from '@/lib/audit';
import { currentEmployeeId, currentRole } from '@/lib/role';
import { buildPayslip, payslipFileName } from '@/lib/payslip';
import { renderPayslipPdf } from '@/lib/payslipPdf';

export const dynamic = 'force-dynamic';

// GET /api/payslips/<line id>/pdf: the Download PDF button. A finalised payslip comes from its stored snapshot.
// Staff can download any payslip. An employee can download only their own, and only once finalised.
export async function GET(_req: Request, { params }: { params: Promise<{ lineId: string }> }) {
  const { lineId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(lineId)) return new Response('Not found', { status: 404 });
  const role = await currentRole();

  try {
    const data = await buildPayslip(lineId);
    if (!data) return new Response('Not found', { status: 404 });
    if (role === 'employee') {
      const me = await currentEmployeeId();
      if (!me || data.employeeId !== me || data.draft) return new Response('Not available', { status: 403 });
    }
    const pdf = await renderPayslipPdf(data);
    await logAction('payslip.download', 'payslip', lineId, {
      employee: data.employee.name, salary_voucher: data.salaryVoucher, pay_date: data.payDate, draft: data.draft, from_snapshot: data.fromSnapshot,
    });
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${payslipFileName(data)}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return new Response(`Could not create the payslip PDF: ${(e as Error).message}`, { status: 500 });
  }
}
