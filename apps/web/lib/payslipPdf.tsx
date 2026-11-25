import 'server-only';
import { renderToBuffer } from '@react-pdf/renderer';
import { PayslipPdf } from '@/components/PayslipPdf';
import type { PayslipData } from './payslip';

/** The payslip PDF as bytes. Used by Download, Save in system and Send email, so all three give the same file. */
export async function renderPayslipPdf(data: PayslipData): Promise<Buffer> {
  return renderToBuffer(<PayslipPdf data={data} />);
}
