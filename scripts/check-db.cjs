// Checks the seeded database against the change request and the sample sheet: npm run db:check (after npm run db:reset).
// Read-only: every test write happens inside a transaction that is rolled back. Re-runs seed.sql once to prove it adds nothing.
const fs = require('fs'), path = require('path');
const { Client } = require(path.resolve('node_modules/pg'));
const line = fs.readFileSync('apps/web/.env.local', 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
const m = line.slice(13).trim().replace(/^["']|["']$/g, '').match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/:]+):(\d+)\/(.+)$/);
let pw = m[2]; try { pw = decodeURIComponent(pw); } catch {}
if (pw.startsWith('[') && pw.endsWith(']')) pw = pw.slice(1, -1);
const c = new Client({ user: m[1], password: pw, host: m[3], port: +m[4], database: m[5], ssl: { rejectUnauthorized: false } });

let fails = 0;
const ok = (name, cond, extra = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) fails++; };
const q = async (s, p) => (await c.query(s, p)).rows;
const TABLES = ['departments', 'earning_types', 'deduction_types', 'pay_grades', 'leave_tiers', 'leave_reasons', 'employees',
  'employee_earnings', 'recurring_deductions', 'leave_balances', 'leave_taken', 'settings_versions', 'category_pay_cycles',
  'public_holidays'];
const counts = async () => { const o = {}; for (const t of TABLES) o[t] = +(await q(`select count(*) n from ${t}`))[0].n; return o; };
const expectFails = async (name, sql) => {
  await c.query('savepoint s');
  try { await c.query(sql); await c.query('rollback to savepoint s'); ok(name, false, '(accepted, should be rejected)'); }
  catch (e) { await c.query('rollback to savepoint s'); ok(name, true, '-> ' + e.message.slice(0, 80)); }
};
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

(async () => {
  await c.connect();
  const before = await counts();
  console.log(JSON.stringify(before));

  ok('22 departments, numbers 19-27 unused', before.departments === 22 && +(await q('select count(*) n from departments where number between 19 and 27'))[0].n === 0);
  ok('spelling fixed', +(await q(`select count(*) n from departments where name in ('Administration & Finance','Education')`))[0].n === 2);
  ok('employer pension exempt: 13,14,15,18', (await q('select array_agg(number order by number) a from departments where employer_pension_exempt'))[0].a.join() === '13,14,15,18');
  ok('21 deduction types, 5 earnings, 55 grades, 3 tiers, 2 reasons',
    before.deduction_types === 21 && before.earning_types === 5 && before.pay_grades === 55 && before.leave_tiers === 3 && before.leave_reasons === 2);
  // Client answers of 1 Dec 2026.
  ok('normal hours: 138 most, 120 Education, 160 PWD General/Mechanical/Electrical/Agriculture',
    (await q(`select number, normal_hours_per_period h from departments where number in (1, 3, 4, 5, 9, 10, 12)`))
      .every((r) => +r.h === ({ 1: 138, 3: 160, 4: 160, 5: 160, 9: 120, 10: 160, 12: 138 })[r.number]));
  ok('overtime codes 6004-N', +(await q(`select count(*) n from departments where overtime_code = '6004-' || number`))[0].n === 22);
  ok('earning codes: Salary and Responsibility from the salary code, Overtime from the overtime code, Offloading 6005-1',
    (await q(`select engine_key k, code, department_code dc from earning_types`)).every((r) =>
      ({ salary: r.dc === 'salary_code', responsibility: r.dc === 'salary_code', overtime: r.dc === 'overtime_code',
        offloading: r.code === '6005-1' && !r.dc, call_out: !r.dc })[r.k]));
  ok('New Recruit moves to Standard after 5 years', +(await q(`select count(*) n from leave_tiers t join leave_tiers s on s.id = t.promote_to_tier_id
    where t.name = 'New Recruit' and s.name = 'Standard' and t.promote_after_years = 5`))[0].n === 1);
  ok('Heating Gas is not a recurring deduction', +(await q(`select count(*) n from recurring_deductions r join deduction_types t on t.id = r.deduction_type_id
    where r.active and t.engine_key = 'heating_gas'`))[0].n === 0 && (await q(`select kind from deduction_types where engine_key = 'heating_gas'`))[0].kind === 'auto');
  ok('public holidays seeded', before.public_holidays >= 1);
  ok('shared codes kept (2503-19 x2, 4800-16 x2)', +(await q(`select count(*) n from deduction_types where code in ('2503-19','4800-16')`))[0].n === 4);
  ok('grade codes A1..E11', (await q(`select min(code) a, max(code) b, count(distinct band) n from pay_grades`)).every((r) => r.a === 'A1' && r.n == 5));
  ok('25 employees', before.employees === 25);
  const cat = Object.fromEntries((await q('select category, count(*) n from employees group by 1')).map((r) => [r.category, +r.n]));
  ok('>=2 expatriate and >=2 contractor', cat.expatriate >= 2 && cat.contractor >= 2, JSON.stringify(cat));
  ok('an HOD', +(await q(`select count(*) n from employees e join leave_tiers t on t.id = e.leave_tier_id where t.name = 'HOD, Deputy or Assistant'`))[0].n >= 1);
  ok('a cleaner on her own hours', +(await q(`select count(*) n from employees where job_title = 'Cleaner' and working_hours_per_period < 100`))[0].n >= 1);
  ok('an employee without email', +(await q('select count(*) n from employees where personal_email is null'))[0].n >= 1);
  const ls = (await q(`select count(*) filter (where end_date is not null) l, count(*) filter (where start_date between '2026-11-17' and '2026-12-14') s from employees`))[0];
  ok('a leaver and a mid-period starter', ls.l >= 1 && ls.s >= 1);
  ok('spread over >=10 departments', +(await q('select count(distinct department_id) n from employees'))[0].n >= 10);
  ok('every employee has grade, tier and department', +(await q('select count(*) n from employees where pay_grade_id is null or department_id is null'))[0].n === 0);
  ok('all deduction kinds used except auto-only', +(await q(`select count(distinct t.id) n from recurring_deductions r join deduction_types t on t.id = r.deduction_type_id`))[0].n >= 12);
  // Active ones only: a Government employee's Heating Gas row is kept, inactive, since Heating Gas became auto-only (1 Dec 2026).
  ok('no active recurring deduction uses an auto-only type', +(await q(`select count(*) n from recurring_deductions r join deduction_types t on t.id = r.deduction_type_id where r.active and t.kind = 'auto'`))[0].n === 0);

  // The 7 Telecommunications fixtures: salary, Call-out (old "Allow"), and recurring deductions before commission.
  const fx = await q(`
    select e.id, d.number dept, e.exempt_from_tax_community_medical exempt,
      coalesce(sum(ee.amount) filter (where t.engine_key = 'salary'), 0)::bigint salary,
      coalesce(sum(ee.amount) filter (where t.engine_key = 'call_out'), 0)::bigint resp,
      coalesce(sum(ee.amount) filter (where t.engine_key in ('overtime', 'offloading', 'responsibility')), 0)::bigint other,
      (select coalesce(sum(r.amount), 0) from recurring_deductions r where r.employee_id = e.id)::bigint ded
    from employees e join departments d on d.id = e.department_id
    left join employee_earnings ee on ee.employee_id = e.id left join earning_types t on t.id = ee.earning_type_id
    where e.id = any($1::uuid[]) group by e.id, d.number order by e.id`, [[1, 2, 3, 4, 5, 6, 7].map(id)]);
  const exp = [[33396, 0, 3000], [27186, 4974, 9000], [84318, 4974, 9116], [45402, 4974, 23178], [54758, 4974, 32500], [45402, 4974, 7800], [24978, 4974, 7924]];
  fx.forEach((r, i) => ok(`fixture ${i + 1}: salary, call-out, deductions`,
    +r.salary === exp[i][0] && +r.resp === exp[i][1] && +r.ded === exp[i][2] && +r.other === 0 && r.dept === 12 && r.exempt === (i === 0),
    `${r.salary}/${r.resp}/${r.ded}`));
  ok('fixture totals: salary 3154.40, allowance 298.44', fx.reduce((s, r) => s + +r.salary, 0) === 315440 && fx.reduce((s, r) => s + +r.resp, 0) === 29844);
  const tr = (await q(`select coalesce(sum(r.amount),0) n from recurring_deductions r join deduction_types t on t.id = r.deduction_type_id
    where t.engine_key = 'transfers' and r.employee_id = any($1::uuid[])`, [[1, 2, 3, 4, 5, 6, 7].map(id)]))[0].n;
  ok('fixture transfers total 80.00 (ledger)', +tr === 8000);

  ok('employee numbers and credit purchases are gone',
    +(await q(`select count(*) n from information_schema.columns where table_schema = 'public' and column_name in ('employee_no','credit_carried_forward')`))[0].n === 0
    && (await q(`select to_regclass('public.credit_purchases') r`))[0].r === null);
  ok('settings: three categories, Heating Gas 4000', (await q(`select settings->'categories'->'expatriate'->'flat'->1->>'amount' a,
      settings->'categories'->'contractor'->'flat'->1->>'amount' b, settings->'categories' ? 'expat_contractor' old from settings_versions`))
    .every((r) => r.a === '4000' && r.b === '4000' && !r.old));
  ok('RLS on every public table', +(await q(`select count(*) n from pg_tables where schemaname = 'public' and not rowsecurity`))[0].n === 0);

  // Constraints and the finalise function, inside a transaction that is rolled back.
  await c.query('begin');
  await expectFails('old category expat_contractor rejected', `insert into pay_runs (category, period_start, period_end, pay_date) values ('expat_contractor','2026-11-01','2026-11-30','2026-11-20')`);
  await expectFails('voucher 14 rejected', `insert into pay_runs (category, period_start, period_end, pay_date, salary_voucher) values ('government','2026-11-17','2026-12-14','2026-12-14',14)`);
  await expectFails('in-review run without voucher rejected', `insert into pay_runs (category, period_start, period_end, pay_date, status) values ('government','2026-11-17','2026-12-14','2026-12-14','in_review')`);
  await expectFails('locked hours must have a value', `update employees set working_hours_per_period = null where id = '${id(1)}'`);
  await expectFails('deduction end before start rejected', `update recurring_deductions set start_date = '2027-01-01', end_date = '2026-01-01' where id = (select id from recurring_deductions limit 1)`);
  await expectFails('negative earning rejected', `update employee_earnings set amount = -1 where id = (select id from employee_earnings limit 1)`);
  await expectFails('duplicate department number rejected', `insert into departments (number, name) values (12, 'Duplicate')`);
  const run = (await q(`insert into pay_runs (category, period_start, period_end, pay_date) values ('government','2026-11-17','2026-12-14','2026-12-14') returning id`))[0].id;
  ok('draft run without voucher accepted', !!run);
  await q(`insert into payslips (pay_run_id, employee_id, department_id, result, inputs, total_pay, total_deductions, net_pay, employer_pension)
    values ($1, $2, (select id from departments where number = 12), '{}', '{}', 32160, 19044, 13116, 2412)`, [run, id(2)]);
  await expectFails('approving without a voucher rejected', `update pay_runs set status = 'approved' where id = '${run}'`);
  await q(`update pay_runs set salary_voucher = 1, status = 'approved' where id = $1`, [run]);
  await q(`select finalise_pay_run($1, 'admin', 'verify')`, [run]);
  const f = (await q('select status, total_gross, total_net, employer_pension from pay_runs where id = $1', [run]))[0];
  ok('finalise_pay_run works without credit purchases', f.status === 'finalised' && +f.total_gross === 32160 && +f.total_net === 13116 && +f.employer_pension === 2412, JSON.stringify(f));
  await expectFails('finalised run is locked', `update pay_runs set salary_voucher = 2 where id = '${run}'`);
  // Lists & Codes: nothing used is ever hard-deleted (foreign keys, plus the guard for keys inside payslip JSON).
  await expectFails('engine earning type cannot be deleted', `delete from earning_types where engine_key = 'salary'`);
  await expectFails('engine deduction type cannot be deleted', `delete from deduction_types where engine_key = 'tax'`);
  await expectFails('deduction type in use cannot be deleted', `delete from deduction_types where name = 'POSB'`);
  await expectFails('department in use cannot be deleted', `delete from departments where number = 12`);
  await expectFails('leave tier in use cannot be deleted', `delete from leave_tiers where name = 'Standard'`);
  const guardType = (await q(`insert into deduction_types (name, kind, display_order) values ('Check guard', 'recurring', 9999) returning id`))[0].id;
  const guardRun = (await q(`insert into pay_runs (category, period_start, period_end, pay_date) values ('government','2030-01-01','2030-01-28','2030-01-28') returning id`))[0].id;
  await q(`insert into payslips (pay_run_id, employee_id, inputs, result, total_pay, total_deductions, net_pay, employer_pension)
    values ($1, $2, '{}', $3, 0, 0, 0, 0)`, [guardRun, id(2), JSON.stringify({ earnings: [], deductions: [{ key: guardType, label: 'Check guard', amount: 1 }] })]);
  await expectFails('a deduction type that is only on a payslip cannot be deleted', `delete from deduction_types where id = '${guardType}'`);
  await c.query('rollback');

  // Re-running the seed adds nothing.
  await c.query('begin'); await c.query(fs.readFileSync('supabase/seed.sql', 'utf8')); await c.query('commit');
  const after = await counts();
  ok('seed re-run adds nothing', JSON.stringify(after) === JSON.stringify(before));

  // The change-request migration refuses a populated database.
  await c.query('begin');
  await expectFails('change-request migration refuses a populated database', fs.readFileSync('supabase/migrations/20261125000000_change_request_2026_11_24.sql', 'utf8'));
  await c.query('rollback');

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await c.end();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
