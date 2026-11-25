-- Change request of 24 Nov 2026, section 8: payslip snapshot and "Save in system".

-- The payslip exactly as shown and printed (names, department, codes, year to date, leave), written by the app just
-- before the run is finalised. After that the lock trigger keeps it unchanged, so a finalised payslip never moves
-- when a name, code or department changes later. Null on drafts: those are built live.
alter table payslips add column if not exists snapshot jsonb;

-- PDFs saved in Supabase Storage (private bucket 'payslips', records kept 7 years). One row per save.
-- RLS (full build): administrators and payroll officers read and add; an employee reads only rows for their own payslips.
create table if not exists payslip_files (
  id           uuid primary key default gen_random_uuid(),
  payslip_id   uuid not null references payslips(id),
  storage_path text not null unique,          -- path inside the 'payslips' bucket
  size_bytes   int not null check (size_bytes > 0),
  sha256       text not null,                 -- fingerprint of the file, to prove later it was not altered
  created_by   text not null,
  created_at   timestamptz not null default now()
);
create index if not exists payslip_files_payslip_idx on payslip_files(payslip_id, created_at desc);

alter table payslip_files enable row level security;
grant all on payslip_files to service_role;
