import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { blockedUntil, checkMovement, checkTreatment, DRUGS, isDate, type MovementInput, type TreatmentInput } from './entry.ts';

const today = '2026-11-28';
const treatment: TreatmentInput = { date: '2026-11-28', diagnosis: 'Мастит', drug: 'Мастиет форте', dose: '1 шприц', route: 'интрацистернально', course: '4', wait: '5' };
const movement: MovementInput = { date: '2026-11-28', to: 'Сухостойные', reason: 'запуск' };
const cow = { status: 'in_herd', birth_date: '2020-05-01', current_group: 'Раздой' };
const groups = ['Раздой', 'Сухостойные'];

test('срок запрета по молоку считается как в базе: дата + курс − 1 + ожидание', () => {
  assert.equal(blockedUntil('2026-11-01', 4, 5), '2026-11-09');
  assert.equal(blockedUntil('2026-11-01', 1, 5), '2026-11-06');
  assert.equal(blockedUntil('2026-12-29', 4, 5), '2027-01-06', 'переход через конец года');
  assert.equal(blockedUntil('2026-11-01', 3, 0), null, 'без ожидания запрета нет');
  assert.equal(blockedUntil('2026-11-01', 0, 2), '2026-11-03', 'курс меньше 1 считается как 1');
});

test('подсказки по препаратам совпадают с тем, что фермеры писали раньше', () => {
  assert.deepEqual(DRUGS['Мастиет форте'], { course: 4, wait: 5 });
  assert.deepEqual(DRUGS['Кобактан 2,5%'], { course: 3, wait: 1 });
});

test('дата должна существовать', () => {
  assert.equal(isDate('2026-02-28'), true);
  assert.equal(isDate('2026-02-31'), false);
  assert.equal(isDate(''), false);
  assert.equal(isDate('28.11.2026'), false);
});

test('лечение: верная запись проходит, ошибки названы по-русски', () => {
  assert.deepEqual(checkTreatment(treatment, today, '2020-05-01'), []);
  assert.deepEqual(checkTreatment({ ...treatment, wait: '0' }, today, null), [], '0 дней ожидания — осознанный ответ');
  assert.match(checkTreatment({ ...treatment, wait: '' }, today, null).join(), /срок ожидания/i, 'пустой срок не превращается в «чисто»');
  assert.match(checkTreatment({ ...treatment, date: '2026-12-01' }, today, null).join(), /в будущем/);
  assert.match(checkTreatment({ ...treatment, date: '2020-04-30' }, today, '2020-05-01').join(), /раньше рождения/);
  assert.match(checkTreatment({ ...treatment, diagnosis: '  ' }, today, null).join(), /диагноз/);
  assert.match(checkTreatment({ ...treatment, course: '0' }, today, null).join(), /Курс/);
  assert.match(checkTreatment({ ...treatment, wait: '-1' }, today, null).join(), /Срок ожидания/);
});

test('перемещение: нельзя в ту же группу, в чужую группу, в прошлое и для выбывших', () => {
  assert.deepEqual(checkMovement(movement, today, cow, groups, '2026-10-01'), []);
  assert.match(checkMovement({ ...movement, to: 'Раздой' }, today, cow, groups, null).join(), /уже в этой группе/);
  assert.match(checkMovement({ ...movement, to: 'Выдуманная' }, today, cow, groups, null).join(), /нет в справочнике/);
  assert.match(checkMovement({ ...movement, to: '' }, today, cow, groups, null).join(), /Выберите группу/);
  assert.match(checkMovement({ ...movement, date: '2026-09-30' }, today, cow, groups, '2026-10-01').join(), /не раньше/);
  assert.match(checkMovement(movement, today, { ...cow, status: 'sold' }, groups, null).join(), /числятся в стаде/);
});

// Запись из формы проходит через настоящие правила базы (PGlite с миграциями).
test('база: ветврач вносит лечение, зоотехник — перемещение, группа меняется сама, автора ставит база', async () => {
  const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
  const [vet, zoo, operator] = [id(1), id(2), id(3)];
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated; grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  for (const u of [vet, zoo, operator]) await db.query('insert into auth.users values ($1)', [u]);
  await db.query("insert into profiles (user_id, role) values ($1, 'vet'), ($2, 'zoo'), ($3, 'operator')", [vet, zoo, operator]);
  const as = (u: string) => db.exec(`reset role; set test.uid = '${u}'; set role authenticated`);

  await db.exec(`reset role`);
  await db.exec(`insert into groups values ('Раздой'), ('Сухостойные')`);
  await db.exec(`insert into animals (id, sex, group_name) values ('10000000-0000-0000-0000-000000000000', 'f', 'Раздой')`);
  const cow = '10000000-0000-0000-0000-000000000000';
  const group = async () => (await db.query<{ g: string }>(`select current_group g from animal_cards where id = '${cow}'`)).rows[0].g;

  await as(vet);
  await db.query(`insert into treatments (animal_id, date, diagnosis, course_days, milk_wait_days, vet) values ($1, '2026-11-28', 'Мастит', 4, 5, 'Ветврач')`, [cow]);
  const row = (await db.query<{ blocked: string; by: string }>(`select milk_blocked_until::text blocked, created_by::text by from treatments`)).rows[0];
  assert.equal(row.blocked, blockedUntil('2026-11-28', 4, 5), 'формула формы и базы совпадает');
  assert.equal(row.by, vet, 'автора поставила база');
  await assert.rejects(db.query(`insert into movements (animal_id, date, to_group) values ($1, '2026-11-28', 'Сухостойные')`, [cow]), /row-level security/, 'ветврач не переводит');

  await as(zoo);
  await db.query(`insert into movements (animal_id, date, from_group, to_group, reason) values ($1, '2026-11-28', 'Раздой', 'Сухостойные', 'запуск')`, [cow]);
  assert.equal(await group(), 'Сухостойные', 'группа обновилась сама');
  await assert.rejects(db.query(`insert into treatments (animal_id, date, diagnosis) values ($1, '2026-11-28', 'Мастит')`, [cow]), /row-level security/, 'зоотехник не лечит');

  await as(operator);
  await assert.rejects(db.query(`insert into movements (animal_id, date, to_group) values ($1, '2026-11-29', 'Раздой')`, [cow]), /row-level security/);
  await assert.rejects(db.query(`insert into treatments (animal_id, date, diagnosis) values ($1, '2026-11-29', 'Мастит')`, [cow]), /row-level security/);
});
