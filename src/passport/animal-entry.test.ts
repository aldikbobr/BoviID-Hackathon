import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { checkAnimal, checkEventDate, cleanInj, type AnimalInput } from './animal-entry.ts';

test('проверка ввода паспорта и событий', () => {
  const a: AnimalInput = { inj: 'kz t1 23456789', inv: '3500', name: '', sex: 'f', breed: '', birth: '2024-01-01', arrival: '2026-01-01', origin: '', originNumber: '', group: 'Карантин', motherInv: '', father: '', note: '' };
  assert.deepEqual(checkAnimal(a, '2026-11-30', true), []);
  assert.equal(cleanInj(a.inj), 'KZT123456789');
  assert.equal(checkAnimal({ ...a, inv: '', sex: '', group: '', inj: '12' }, '2026-11-30', true).length, 4);
  assert.deepEqual(checkAnimal({ ...a, inv: '', sex: '', group: '' }, '2026-11-30', false), [], 'при правке номер и группа не спрашиваются');
  assert.equal(checkAnimal({ ...a, arrival: '2023-01-01' }, '2026-11-30', true).length, 1);
  assert.equal(checkEventDate('2026-01-01', '2026-11-30', '2026-02-01').length, 1);
});

test('база: паспорт купленного животного и права на ввод', async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated; grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  const zoo = '00000000-0000-0000-0000-000000000001', vet = '00000000-0000-0000-0000-000000000002';
  await db.exec(`
    insert into auth.users values ('${zoo}'), ('${vet}');
    insert into profiles (user_id, role) values ('${zoo}', 'zoo'), ('${vet}', 'vet');
    insert into groups values ('Карантин');
  `);
  const as = (user: string) => db.exec(`reset role; set test.uid = '${user}'; set role authenticated`);
  const add = (inv: number, inj: string) => db.query<{ id: string }>(
    `select add_animal($1, $2, 'Новая', 'f', 'Голштинская', '2024-01-01', '2026-01-01', 'покупка', '', 'Карантин', null, '') id`, [inj, inv]);

  await as(vet);
  await assert.rejects(add(1, 'KZT000000001'), /row-level security/);

  await as(zoo);
  const { rows: [{ id }] } = await add(1, 'KZT000000001');
  const card = await db.query<{ current_group: string; created_by: string }>('select current_group, created_by from animal_cards where id = $1', [id]);
  assert.deepEqual(card.rows[0], { current_group: 'Карантин', created_by: zoo });
  await assert.rejects(add(1, 'KZT000000002'), /уже есть у животного в стаде/);
  await assert.rejects(add(2, 'KZT000000001'), /уже есть/);

  await db.query(`update animals set name = 'Исправлено' where id = $1`, [id]);
  await db.query(`insert into inseminations (animal_id, date) values ($1, '2026-02-01')`, [id]);
  await db.query(`update inseminations set usg_date = '2026-03-01', usg_result = 'pregnant'`);
  await assert.rejects(db.query(`insert into vet_events (animal_id, date, kind) values ($1, '2026-02-01', 'x')`, [id]), /row-level security/);
  await as(vet);
  await db.query(`insert into vet_events (animal_id, date, kind) values ($1, '2026-02-01', 'Туберкулинизация')`, [id]);
  await db.query(`update animals set name = 'Чужое'`);
  assert.equal((await db.query<{ name: string }>('select name from animals')).rows[0].name, 'Исправлено', 'ветврач паспорт не правит');
});
