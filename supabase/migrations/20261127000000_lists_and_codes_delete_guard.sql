-- Lists & Codes (change request section 11): never hard-delete anything that has been used.
--
-- Foreign keys already refuse to delete a department, pay grade, leave tier, leave reason, earning type or deduction
-- type that an employee, a recurring deduction, a standing earning, a leave entry, a run or a payslip points at.
-- Payslips name earnings and deductions by key inside their JSON (inputs and result), which no foreign key covers.
-- This guard closes that gap, and keeps the rows the payroll engine relies on (those with an engine_key).
-- The app only offers Delete for rows that look unused; this is the safety net. Errors use the foreign-key code
-- (23503), so the app shows one message: "used, so it can only be deactivated".

create or replace function guard_lookup_delete() returns trigger
language plpgsql as $$
declare
  k     text := coalesce(old.engine_key, old.id::text);  -- the key payslip lines carry (see typeKey in the app)
  part  text := case tg_table_name when 'earning_types' then 'earnings' else 'deductions' end;
  input text := case tg_table_name when 'earning_types' then 'earnings' else 'recurringDeductions' end;
begin
  if old.engine_key is not null then
    raise exception '% "%" is used by the payroll engine and cannot be deleted. Deactivate it instead.', tg_table_name, old.name
      using errcode = '23503';
  end if;
  if exists (
    select 1 from payslips p
    where p.result -> part @> jsonb_build_array(jsonb_build_object('key', k))
       or p.inputs -> input @> jsonb_build_array(jsonb_build_object('key', k))
  ) then
    raise exception '% "%" appears on payslips and cannot be deleted. Deactivate it instead.', tg_table_name, old.name
      using errcode = '23503';
  end if;
  return old;
end $$;

drop trigger if exists earning_types_guard_delete on earning_types;
create trigger earning_types_guard_delete before delete on earning_types
  for each row execute function guard_lookup_delete();

drop trigger if exists deduction_types_guard_delete on deduction_types;
create trigger deduction_types_guard_delete before delete on deduction_types
  for each row execute function guard_lookup_delete();
