import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as n from './normalize.ts';
import { parse, type Sheets } from './parse.ts';

test('даты трёх видов и число Excel', () => {
  for (const v of ['18.04.2022', '18.04.22', '18/04/2022', '2022-04-18', 44669]) assert.equal(n.date(v), '2022-04-18', String(v));
  assert.equal(n.date('31.02.2022'), null);
  assert.equal(n.date(''), null);
});

test('ИНЖ, числа, группы, результаты', () => {
  for (const v of ['KZT123456789', 'T123456789', 'KZ T1 23456789', 'kzt123456789']) assert.equal(n.inj(v), 'KZT123456789', v);
  assert.equal(n.inj(null), null);
  assert.equal(n.num('24,3'), 24.3);
  for (const v of ['Дойное 1', 'Дойная гр. 1', 'дойн.1']) assert.equal(n.group(v).name, 'Дойная 1');
  assert.equal(n.group('Тёлки 6-12 мес.').name, n.group('Телки 6-12 мес').name);
  for (const v of ['отр.', 'отр', '-', 'отрицательно']) assert.equal(n.labResult(v), 'neg', v);
  assert.equal(n.diagnosis('мастит кл.'), 'Мастит');
  assert.equal(n.status('выбыла'), 'left');
});

const REG = ['Инв. №', 'ИНЖ', 'Кличка', 'Пол', 'Порода', 'Дата рождения', 'Мать', 'Отец', 'Происхождение', 'Номер страны происхождения', 'Дата поступления', 'Группа', 'Статус', 'Примечание'];
const cow = (inv: number, id: string, born: string, state: string) => [inv, id, null, 'тёлка', 'голшт.', born, null, null, null, null, null, null, state, null];

const book = (extra: Partial<Sheets>): Sheets => ({
  'Реестр': [REG],
  'Осеменения': [['Дата', 'Инв. №', 'Бык', 'Семя с заданным полом', 'Техник', 'Как выявили готовность', 'Дата УЗИ', 'Результат УЗИ']],
  'Отёлы': [['Дата отёла', 'Инв. № коровы', '№ лактации', 'Ход отёла', 'Пол телёнка', 'Вес телёнка, кг', 'Инв. № телёнка', 'Примечание']],
  'Контрольные дойки': [['Animal ID', 'Test date', 'Milk (kg)', 'Fat (%)', 'Protein (%)', 'SCC (x1000/ml)', 'DIM']],
  'Ветжурнал': [['Дата', 'Животное', 'Диагноз', 'Препарат', 'Доза', 'Способ введения', 'Курс, дн.', 'Ожидание по молоку, дн.', 'Ветврач']],
  'Ветмероприятия': [['Дата', 'ИНЖ', 'Мероприятие', 'Препарат / метод', 'Серия', 'Результат']],
  'Перемещения': [['Дата', 'Инв. №', 'Откуда', 'Куда', 'Основание']],
  'Выбытие': [['Дата', 'ИНЖ', 'Инв. №', 'Вид выбытия', 'Причина', 'Живой вес, кг', 'Акт №']],
  'Быки': [['Код', 'Кличка', 'Порода', 'Поставщик', 'Страна']],
  ...extra,
});

test('повторный инвентарный номер: событие достаётся тому, кто был на ферме', () => {
  const sheets = book({});
  sheets['Реестр'].push(cow(1027, 'KZT000000001', '26.07.2020', 'выбыла'), cow(1027, 'KZT000000002', '10.05.2025', 'в стаде'));
  sheets['Осеменения'].push(['01.03.2022', 1027, null, null, null, null, null, null], ['01.08.2026', 1027, null, null, null, null, null, null]);
  const p = parse(sheets);
  assert.deepEqual(p.inseminations.map((i) => i.animal_id), [p.animals[0].id, p.animals[1].id]);
});

test('телёнок не из реестра создаётся из отёла и получает ИНЖ из акта выбытия', () => {
  const sheets = book({});
  sheets['Реестр'].push(cow(1001, 'KZT000000001', '14.04.2020', 'в стаде'));
  sheets['Отёлы'].push(['01.05.2022', 1001, 1, 'лёгкий', 'б', 40, 1300, null]);
  sheets['Выбытие'].push(['15.05.2022', 'T100000009', 1300, 'продажа', 'откорм', 50, '1/22']);
  const p = parse(sheets);
  const calf = p.animals[1];
  assert.equal(calf.mother_id, p.animals[0].id);
  assert.equal(calf.inj, 'KZT100000009');
  assert.equal(calf.status, 'sold');
  assert.equal(p.calvings[0].calf_id, calf.id);
});

test('неразобранная строка не теряется, а попадает в проблемы', () => {
  const sheets = book({});
  sheets['Перемещения'].push(['когда-то', 5, null, 'Раздой', null]);
  const p = parse(sheets);
  assert.equal(p.movements.length, 0);
  assert.deepEqual(p.import_issues.map((i) => [i.sheet, i.row_no, i.level]), [['Перемещения', 2, 'skipped']]);
});

test('чужой файл отклоняется понятной ошибкой', () => {
  assert.throws(() => parse({ 'Лист1': [['a']] }), /нет листа «Реестр»/);
});
