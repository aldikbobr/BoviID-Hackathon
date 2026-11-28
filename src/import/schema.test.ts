// Схема и права проверяются на настоящем Postgres в памяти (PGlite).
// С переменной DATASET=путь_к_xlsx дополнительно грузится весь файл заказчика.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { parse } from './parse.ts';
import { load, type Write } from './load.ts';
import { readWorkbook } from './workbook.ts';

const users = { head: '00000000-0000-0000-0000-000000000001', operator: '00000000-0000-0000-0000-000000000002', nobody: '00000000-0000-0000-0000-000000000003' };

async function database() {
  const db = new PGlite();
  // то, что в Supabase уже есть
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated;
    grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  for (const id of Object.values(users)) await db.query('insert into auth.users values ($1)', [id]);
  await db.query("insert into profiles (user_id, role) values ($1, 'head'), ($2, 'operator')", [users.head, users.operator]);
  return db;
}

async function as(db: PGlite, user: keyof typeof users) {
  await db.exec(`reset role; set test.uid = '${users[user]}'; set role authenticated`);
}

const writer = (db: PGlite): Write => async (table, rows) => {
  const columns = Object.keys(rows[0]).join(', ');
  await db.query(`insert into ${table} (${columns}) select ${columns} from json_populate_recordset(null::${table}, $1)`, [JSON.stringify(rows)]);
};

const count = async (db: PGlite, table: string) => (await db.query<{ n: number }>(`select count(*)::int n from ${table}`)).rows[0].n;

test('права ролей и срок «молока под запретом»', async () => {
  const db = await database();
  await as(db, 'head');
  await db.exec(`insert into animals (id, sex) values ('10000000-0000-0000-0000-000000000000', 'f')`);
  await db.exec(`insert into treatments (animal_id, date, diagnosis, course_days, milk_wait_days)
    values ('10000000-0000-0000-0000-000000000000', '2026-11-01', 'Мастит', 4, 5)`);
  const until = await db.query<{ d: string }>('select milk_blocked_until::text d from treatments');
  assert.equal(until.rows[0].d, '2026-11-09');

  await as(db, 'operator');
  assert.equal(await count(db, 'animals'), 1);
  assert.equal(await count(db, 'vet_events'), 0);
  await db.exec(`insert into milk_tests (animal_id, date, milk_kg) values ('10000000-0000-0000-0000-000000000000', '2026-11-02', 20)`);
  await assert.rejects(db.exec(`insert into animals (sex) values ('f')`), /row-level security/);
  await assert.rejects(db.exec('delete from animals'), /permission denied/);
  assert.equal(await count(db, 'profiles'), 2, 'коллеги видны по именам');
  await db.exec(`insert into milk_tests (animal_id, date, created_by) values ('10000000-0000-0000-0000-000000000000', '2026-11-03', '${users.head}')`);
  assert.equal(await count(db, `milk_tests where created_by = '${users.head}'`), 0, 'автора нельзя подделать');

  await as(db, 'nobody');
  assert.equal(await count(db, 'animals'), 0, 'без роли ничего не видно');
  assert.equal(await count(db, 'profiles'), 0, 'без роли не видно и коллег');

  await as(db, 'head');
  await db.exec(`update treatments set dose = '1'`);
  assert.equal(await count(db, 'audit_log'), 1, 'исправление записано в журнал');
  await assert.rejects(db.exec('delete from treatments'), /permission denied/);
});

test('весь файл заказчика загружается в базу', { skip: !process.env.DATASET }, async () => {
  const db = await database();
  await as(db, 'head');
  const data = parse(readWorkbook(fs.readFileSync(process.env.DATASET!)));
  await load(data, writer(db));
  for (const table of Object.keys(data) as (keyof typeof data)[]) assert.equal(await count(db, table), data[table].length, table);
  assert.equal(await count(db, 'animals where mother_id is not null'), data.animals.filter((a) => a.mother_id).length);
  assert.equal(await count(db, 'audit_log'), 0, 'загрузка не засоряет журнал исправлений');
});
