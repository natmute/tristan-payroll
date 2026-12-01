'use server';
import { createHash } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/supabase';
import { actor, logAction } from '@/lib/audit';
import { requireRole } from '@/lib/role';
import { FormError, run, text, type ActionResult } from '@/lib/form';
import { buildPayslip } from '@/lib/payslip';
import { renderPayslipPdf } from '@/lib/payslipPdf';

// The payslip buttons (change request, section 8). They act on the stored snapshot of a finalised payslip.
// Download PDF is the GET route /api/payslips/<line>/pdf, which writes its own audit entry.

const STAFF = ['admin', 'payroll_officer'] as const;
const BUCKET = 'payslips'; // private Supabase Storage bucket, created by the baseline migration
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function finalisedPayslip(lineId: string, what: string) {
  const data = await buildPayslip(lineId);
  if (!data) throw new FormError('This payslip no longer exists.');
  if (data.draft) throw new FormError(`Payslips are ${what} once the run is finalised. Until then the figures can still change.`);
  return data;
}

/** Save in system: the PDF goes to Supabase Storage, with a payslip_files row and an audit entry. Each save is a new file. */
export async function savePayslip(lineId: string): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const data = await finalisedPayslip(lineId, 'saved');
    const pdf = await renderPayslipPdf(data);
    const sha256 = createHash('sha256').update(pdf).digest('hex');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const path = `${data.payDate.slice(0, 4)}/${data.runId}/${lineId}/${stamp}.pdf`;

    const supabase = db();
    const { error: upError } = await supabase.storage.from(BUCKET).upload(path, pdf, { contentType: 'application/pdf', upsert: false });
    if (upError) throw new FormError(`Could not save the PDF: ${upError.message}`);
    const who = await actor();
    const { data: row, error } = await supabase.from('payslip_files')
      .insert({ payslip_id: lineId, storage_path: path, size_bytes: pdf.length, sha256, created_by: who.name }).select('id').single();
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]); // keep storage and the table in step
      throw new FormError(`Could not record the saved PDF: ${error.message}`);
    }
    await logAction('payslip.save', 'payslip', lineId, {
      employee: data.employee.name, salary_voucher: data.salaryVoucher, pay_date: data.payDate, file_id: row.id, path, size_bytes: pdf.length, sha256,
    });
    revalidatePath(`/payroll/${data.runId}`);
    revalidatePath(`/payroll/${data.runId}/${lineId}`);
  });
}

/**
 * Send email: the PDF as an attachment to the personal email on file. With no email on file, staff may type an address
 * for this one send (it is not saved on the employee). STUB: nothing is sent until the email service is connected.
 * The sender is PAYSLIP_EMAIL_FROM (client, 1 Dec 2026: finance@tdc-gov.com).
 * TODO(client): which email service hosts that mailbox (for example Microsoft 365 or Google Workspace)?
 */
export async function sendPayslip(lineId: string, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await requireRole([...STAFF]);
    const data = await finalisedPayslip(lineId, 'emailed');
    const typed = text(fd, 'to');
    const onFile = data.employee.email;
    if (onFile && typed) throw new FormError('This employee has an email on file. Change it on the employee record instead.');
    const to = onFile ?? typed;
    if (!to) throw new FormError('There is no email on file. Type an address for this send, or download the PDF and hand it out.');
    if (!EMAIL.test(to)) throw new FormError('That does not look like an email address.');

    const pdf = await renderPayslipPdf(data); // the attachment a real send would carry
    await logAction('payslip.email', 'payslip', lineId, {
      employee: data.employee.name, salary_voucher: data.salaryVoucher, pay_date: data.payDate,
      from: process.env.PAYSLIP_EMAIL_FROM || null,
      to, address: onFile ? 'on file' : 'typed for this send only', attachment_bytes: pdf.length,
      delivery: 'stub: nothing was sent (email service not connected yet)',
    });
  });
}
