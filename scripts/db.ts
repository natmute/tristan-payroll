// Database setup scripts. Run through npm (they are bundled with esbuild first):
//   npm run db:migrate   applies any migration in supabase/migrations that has not run yet (in filename order)
//   npm run db:reset     DESTROYS all data in the project's database, then applies every migration and supabase/seed.sql
//   npm run db:seed      runs supabase/seed.sql again: it only adds what is missing (new reference rows, demo employees)
//
// Reads DATABASE_URL from apps/web/.env.local. Fictional demo data only. Never point this at a real database.
// The October demo payroll runs (formerly `db:history`) come back once the engine is updated for the change request.
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
const root = process.cwd();

function connection(): Client {
  const envFile = path.join(root, 'apps/web/.env.local');
  if (!fs.existsSync(envFile)) throw new Error('apps/web/.env.local not found. Run this from the repo root.');
  const line = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL is missing from apps/web/.env.local.');
  // Parsed by hand so passwords with special characters work.
  const m = line.slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '')
    .match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^@/:]+):(\d+)\/(.+)$/);
  if (!m) throw new Error('DATABASE_URL does not look like postgresql://user:password@host:port/database.');
  let password = m[2];
  try { password = decodeURIComponent(password); } catch { /* use as typed */ }
  if (password.startsWith('[') && password.endsWith(']')) {
    console.warn('Note: the password in DATABASE_URL is wrapped in [square brackets]. Brackets are from the template and are not part of the password. Ignoring them.');
    password = password.slice(1, -1);
  }
  return new Client({ user: m[1], password, host: m[3], port: Number(m[4]), database: m[5], ssl: { rejectUnauthorized: false } });
}

const MIGRATIONS = 'supabase/migrations';

/** Runs one SQL file in its own transaction: all of it applies, or none of it. */
async function runFile(c: Client, file: string, after?: () => Promise<unknown>) {
  await c.query('begin');
  try {
    await c.query(fs.readFileSync(path.join(root, file), 'utf8'));
    if (after) await after();
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw new Error(`${file}: ${(e as Error).message}`);
  }
  console.log(`Applied ${file}`);
}

async function migrate(c: Client) {
  await c.query(`create table if not exists schema_migrations (
    version text primary key, applied_at timestamptz not null default now())`);
  await c.query('alter table schema_migrations enable row level security');
  const done = new Set((await c.query('select version from schema_migrations')).rows.map((r) => r.version as string));
  const files = fs.readdirSync(path.join(root, MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files.filter((x) => !done.has(x))) {
    await runFile(c, `${MIGRATIONS}/${f}`, () => c.query('insert into schema_migrations (version) values ($1)', [f]));
  }
  if (files.every((f) => done.has(f))) console.log('No migrations to apply.');
}

async function reset(c: Client) {
  console.log('Dropping all tables and payroll functions in the public schema...');
  const tables = (await c.query(`select tablename from pg_tables where schemaname = 'public'`)).rows.map((r) => `"${r.tablename}"`);
  if (tables.length) await c.query(`drop table if exists ${tables.join(', ')} cascade`);
  // Our own functions only: anything that belongs to an extension is left alone.
  const funcs = (await c.query(`
    select p.oid::regprocedure::text as sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`)).rows;
  for (const f of funcs) await c.query(`drop function if exists ${f.sig} cascade`);
  await migrate(c);
  await runFile(c, 'supabase/seed.sql');
}

(async () => {
  const [command, flag] = process.argv.slice(2);
  if (command !== 'migrate' && command !== 'reset' && command !== 'seed') {
    console.error('Usage: db.cjs migrate | seed | reset --yes');
    process.exit(1);
  }
  if (command === 'reset' && flag !== '--yes') {
    console.error('reset DELETES ALL DATA in the database named in apps/web/.env.local. Re-run with --yes to confirm.');
    process.exit(1);
  }
  const c = connection();
  c.on('error', () => { /* a dropped idle connection must not hide the real error */ });
  await c.connect();
  try {
    if (command === 'reset') await reset(c);
    else if (command === 'seed') await runFile(c, 'supabase/seed.sql');
    else await migrate(c);
    console.log('Done.');
  } finally {
    await c.end().catch(() => {});
  }
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
