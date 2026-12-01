import { ActionForm } from './ActionForm';
import { dateTimeGmt } from '@/lib/format';
import { savePayslip, sendPayslip } from '@/app/payroll/payslipActions';

export type SavedFile = { id: string; created_at: string; created_by: string };

const link = 'rounded border border-primary-600 px-3 py-1 text-sm font-medium text-primary-700 hover:bg-primary-50';

/**
 * The three payslip buttons (change request, section 8): Save in system, Download PDF, Send email.
 * Save and Send act on finalised payslips only (the stored snapshot); a draft can be downloaded, marked DRAFT.
 * Email is a demo: nothing is sent until the email service behind PAYSLIP_EMAIL_FROM is connected.
 */
export function PayslipButtons({
  lineId, name, draft, email, lastSaved, compact = false,
}: {
  lineId: string;
  /** For screen readers, in a list of payslips. */
  name: string;
  draft: boolean;
  /** The personal email on file, if any. */
  email: string | null;
  lastSaved?: SavedFile | null;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-wrap items-start gap-2 ${compact ? 'text-xs' : ''}`}>
      {draft ? (
        <span className="py-1 text-xs text-slate-500">Save and email once the run is finalised.</span>
      ) : (
        <div>
          <ActionForm action={savePayslip.bind(null, lineId)} submitLabel="Save in system" compact successMessage="Saved in the system.">
            <span className="sr-only">Payslip for {name}</span>
          </ActionForm>
          {lastSaved && <p className="mt-1 text-xs text-slate-500">Last saved {dateTimeGmt(lastSaved.created_at)}</p>}
        </div>
      )}
      <a href={`/api/payslips/${lineId}/pdf`} download className={`${link} mt-2`} aria-label={`Download PDF, payslip for ${name}`}>
        Download PDF
      </a>
      {!draft && (
        <ActionForm action={sendPayslip.bind(null, lineId)} submitLabel="Send email (demo)" compact
          successMessage={`Demo only: nothing was sent. A real send would attach the PDF${email ? ` and go to ${email}` : ''}. Recorded in the audit log.`}>
          {process.env.PAYSLIP_EMAIL_FROM && <p className="text-xs text-slate-500">From {process.env.PAYSLIP_EMAIL_FROM}</p>}
          {email ? (
            <p className="text-xs text-slate-500">To {email}</p>
          ) : (
            <label className="block text-xs text-slate-600">
              No email on file. Address for this send only
              <input type="email" name="to" required placeholder="name@example.com" aria-label={`Email address for this send, payslip for ${name}`}
                className="mt-0.5 block w-48 rounded border border-slate-300 px-2 py-1 text-sm" />
            </label>
          )}
        </ActionForm>
      )}
    </div>
  );
}
