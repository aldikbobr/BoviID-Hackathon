import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { checkCalving, checkMilk, daysInMilk } from './cow-entry.ts';

test('проверка ввода отёла и дойки', () => {
  const calving = { date: '2026-11-01', lactation: '2', ease: '', sex: '', weight: '', inv: '', note: '' };
  assert.deepEqual(checkCalving(calving, '2026-11-29', '2022-01-01'), []);
  assert.equal(checkCalving({ ...calving, inv: '3500' }, '2026-11-29', null).length, 1, 'с номером телёнка нужен пол');
  assert.equal(checkCalving({ ...calving, date: '2026-12-01' }, '2026-11-29', null).length, 1);
  assert.deepEqual(checkMilk({ date: '2026-11-01', milk: '24,3', fat: '', protein: '', scc: '' }, '2026-11-29', null), []);
  assert.equal(checkMilk({ date: '2026-11-01', milk: '', fat: '99', protein: '', scc: '' }, '2026-11-29', null).length, 2);
  assert.equal(daysInMilk('2026-11-11', ['2025-01-01', '2026-11-01', '2026-12-01']), 10);
  assert.equal(daysInMilk('2024-01-01', ['2025-01-01']), null);
});

test('отёл в базе: телёнок попадает в реестр, права и повторы проверяются', async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated; grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  const operator = '00000000-0000-0000-0000-000000000001', vet = '00000000-0000-0000-0000-000000000002';
  const cow = '10000000-0000-0000-0000-000000000001';
  await db.exec(`
    insert into auth.users values ('${operator}'), ('${vet}');
    insert into profiles (user_id, role) values ('${operator}', 'operator'), ('${vet}', 'vet');
    insert into groups values ('Профилакторий');
    insert into animals (id, inv_no, sex, birth_date) values ('${cow}', 1, 'f', '2022-01-01');
  `);
  const as = (user: string) => db.exec(`reset role; set test.uid = '${user}'; set role authenticated`);
  const call = (date: string, inv: number | null) =>
    db.query(`select register_calving($1, $2, 1, 'лёгкий', 'f', 35, '', $3) calf`, [cow, date, inv]);

  await as(vet);
  await assert.rejects(call('2026-01-01', null), /permission denied/);
  await as('00000000-0000-0000-0000-000000000009');
  await assert.rejects(call('2026-01-01', null), /permission denied/, 'без роли нельзя');

  await as(operator);
  await call('2026-01-01', 500);
  const calf = await db.query<{ current_group: string; mother_id: string; created_by: string }>('select current_group, mother_id, created_by from animal_cards where inv_no = 500');
  assert.deepEqual(calf.rows[0], { current_group: 'Профилакторий', mother_id: cow, created_by: operator });
  await call('2026-01-01', 501); // двойня
  await assert.rejects(call('2026-02-01', 500), /уже есть/);
  await assert.rejects(call('2026-01-01', null), /уже записан/);
  await assert.rejects(call('2030-01-01', null), /будущем/);
  const n = await db.query<{ n: number }>('select count(*)::int n from calvings');
  assert.equal(n.rows[0].n, 2);
});

test('выбытие, госпиталь и неизвестный срок в базе', async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated; grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  const vet = '00000000-0000-0000-0000-000000000002', operator = '00000000-0000-0000-0000-000000000001';
  const cow = '10000000-0000-0000-0000-000000000001';
  await db.exec(`
    insert into auth.users values ('${vet}'), ('${operator}');
    insert into profiles (user_id, role) values ('${vet}', 'vet'), ('${operator}', 'operator');
    insert into animals (id, inv_no, sex) values ('${cow}', 1, 'f');
  `);
  const as = (user: string) => db.exec(`reset role; set test.uid = '${user}'; set role authenticated`);
  const exit = (kind: string) => db.query(`select record_exit($1, '2026-03-01', $2, 'причина', null, '')`, [cow, kind]);

  await as(operator);
  await assert.rejects(exit('гибель'), /permission denied/);
  await as(vet);
  await db.query(`insert into treatments (animal_id, date, diagnosis) values ($1, '2026-01-01', 'Мастит')`, [cow]);
  const t = await db.query<{ w: number | null; u: string | null }>('select milk_wait_days w, milk_blocked_until u from treatments');
  assert.deepEqual(t.rows[0], { w: null, u: null }, 'не указан срок — не ноль');
  await db.query(`select to_hospital($1, '2026-02-01', '')`, [cow]);
  assert.equal((await db.query<{ g: string }>('select current_group g from animal_cards')).rows[0].g, 'Госпиталь');
  await assert.rejects(exit('продажа'), /permission denied/, 'ветврач не продаёт');
  await exit('гибель');
  assert.equal((await db.query<{ s: string }>('select status s from animals')).rows[0].s, 'dead');
  await assert.rejects(exit('гибель'), /не числится в стаде/);
});
