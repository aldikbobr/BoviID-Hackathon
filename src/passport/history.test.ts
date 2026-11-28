import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lactations, milkBlockedUntil, warnings, type Animal, type Calving, type MilkTest, type Treatment } from './history.ts';

const calving = (date: string, lactation: number) => ({ date, lactation }) as Calving;
const milk = (date: string, milk_kg: number) => ({ date, milk_kg, fat: null, protein: null, scc: null }) as MilkTest;

test('дойки раскладываются по лактациям, двойня не удваивает лактацию', () => {
  const rows = lactations(
    [calving('2024-05-01', 2), calving('2023-04-01', 1), calving('2024-05-01', 2)],
    [milk('2023-01-01', 10), milk('2023-05-01', 20), milk('2023-06-01', 30), milk('2024-06-01', 40)],
  );
  assert.deepEqual(rows.map((r) => [r.label, r.tests, r.avgMilk]), [['2', 1, 40], ['1', 2, 25], ['отёл до начала учёта', 1, 10]]);
});

test('запрет по молоку действует с даты лечения по последний день включительно', () => {
  const t = [{ date: '2026-11-01', milk_blocked_until: '2026-11-06' }] as Treatment[];
  assert.equal(milkBlockedUntil(t, '2026-10-31'), null);
  assert.equal(milkBlockedUntil(t, '2026-11-06'), '2026-11-06');
  assert.equal(milkBlockedUntil(t, '2026-11-07'), null);
});

test('расхождения истории видны', () => {
  const a = { inj: null, birth_date: '2020-01-01', mother_id: 'm', father_code: 'b', status: 'in_herd', group_name: 'Раздой', current_group: 'Дойная 1' } as Animal;
  assert.deepEqual(warnings(a, []), ['Нет ИНЖ', 'Группа в реестре «Раздой», а по последнему перемещению «Дойная 1»']);
});
