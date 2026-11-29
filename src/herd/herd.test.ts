import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { activeUnmatched, byGroup, count, type Cow } from './herd.ts';

test('сводка по группам', () => {
  const cow = (current_group: string | null, extra: Partial<Cow>) => ({ current_group, blocked_until: null, ...extra }) as Cow;
  const cows = [cow('Раздой', { pregnant: true }), cow('Раздой', { no_inj: true }), cow(null, { blocked_until: '2026-11-01' })];
  assert.deepEqual(byGroup(cows).map((g) => [g.name, g.heads, g.pregnant, g.blocked, g.incomplete]), [['Раздой', 2, 1, 0, 1], ['Без группы', 1, 0, 1, 0]]);
  assert.equal(count(cows, 'no_inj'), 1);
});

test('записи без коровы: действует только незакончившийся запрет', () => {
  const row = (d: string, wait: number) => [d, 'Зорька', 'Мастит', 'препарат', null, null, 4, wait, null];
  const rows = [row('01.11.2026', 5), row('01.11.2026', 0), row('20.11.2026', 5)];
  assert.deepEqual(activeUnmatched(rows, '2026-11-09').map((r) => r.until), ['2026-11-09']);
  assert.equal(activeUnmatched(rows, '2026-11-10').length, 0);
  const empty = ['01.11.2026', 'Зорька', 'Мастит', 'препарат', null, null, 4, null, null];
  assert.deepEqual(activeUnmatched([empty], '2026-11-20').map((r) => r.until), [null], 'пустой срок — не «чисто»');
  assert.equal(activeUnmatched([empty], '2027-01-01').length, 0);
});

test('расчёт стада в базе: стельность, лечение, запрет и права ролей', async () => {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to authenticated; grant execute on function auth.uid() to authenticated;
  `);
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(file, dir), 'utf8'));
  const head = '00000000-0000-0000-0000-000000000001', operator = '00000000-0000-0000-0000-000000000002';
  const a = '10000000-0000-0000-0000-000000000001', b = '10000000-0000-0000-0000-000000000002';
  await db.exec(`
    insert into auth.users values ('${head}'), ('${operator}');
    insert into profiles (user_id, role) values ('${head}', 'head'), ('${operator}', 'operator');
    insert into animals (id, inv_no, sex) values ('${a}', 1, 'f'), ('${b}', 2, 'f');
    insert into inseminations (animal_id, date, usg_result) values ('${a}', '2026-01-01', 'pregnant'), ('${b}', '2025-01-01', 'pregnant');
    insert into calvings (animal_id, date) values ('${b}', '2025-10-01');
    insert into treatments (animal_id, date, diagnosis, course_days, milk_wait_days) values ('${a}', '2026-11-01', 'Мастит', 4, 5);
    insert into import_issues (sheet, row_no, level, problem) values ('Ветжурнал', 2, 'skipped', 'x'), ('Реестр', 3, 'check', 'y');
  `);
  const state = async (user: string, on: string) => {
    await db.exec(`reset role; set test.uid = '${user}'; set role authenticated`);
    return (await db.query<{ pregnant: boolean; treated: boolean; until: string | null }>(
      'select pregnant, treated, blocked_until::text until from herd_state($1)', [on])).rows;
  };
  assert.deepEqual(await state(head, '2026-11-04'), [{ pregnant: true, treated: true, until: '2026-11-09' }, { pregnant: false, treated: false, until: null }]);
  assert.deepEqual((await state(head, '2026-11-10'))[0], { pregnant: true, treated: false, until: null });

  assert.equal((await state(operator, '2026-11-04'))[0].until, '2026-11-09', 'оператор видит запрет');
  const issues = await db.query<{ n: number }>('select count(*)::int n from import_issues');
  assert.equal(issues.rows[0].n, 1, 'оператору видны только непривязанные записи ветжурнала');
});
