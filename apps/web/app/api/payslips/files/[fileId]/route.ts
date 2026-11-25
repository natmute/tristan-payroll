import { db } from '@/lib/supabase';
import { logAction } from '@/lib/audit';
import { currentRole } from '@/lib/role';

export const dynamic = 'force-dynamic';

// GET /api/payslips/files/<file id>: a PDF saved with "Save in system", exactly as stored. Staff only.
export async function GET(_req: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return new Response('Not found', { status: 404 });
  if ((await currentRole()) === 'employee') return new Response('Not available', { status: 403 });

  const supabase = db();
  const { data: file, error } = await supabase.from('payslip_files').select('payslip_id, storage_path').eq('id', fileId).maybeSingle();
  if (error) return new Response(`Could not read the file record: ${error.message}`, { status: 500 });
  if (!file) return new Response('Not found', { status: 404 });
  const { data: blob, error: dlError } = await supabase.storage.from('payslips').download(file.storage_path);
  if (dlError || !blob) return new Response(`Could not fetch the saved PDF: ${dlError?.message ?? 'missing'}`, { status: 502 });
  await logAction('payslip.file_download', 'payslip', file.payslip_id, { file_id: fileId, path: file.storage_path });
  return new Response(await blob.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${file.storage_path.split('/').pop()}"`,
      'Cache-Control': 'no-store',
    },
  });
}
