// Девять листов Excel → единая модель. Ничего не выбрасывается молча: см. issues.
import * as n from './normalize.ts';
import type { Cell } from './normalize.ts';

export type Sheets = Record<string, Cell[][]>; // первая строка листа — заголовки

export interface Animal {
  id: string; inj: string | null; inv_no: number | null; name: string | null; sex: 'f' | 'm';
  breed: string | null; birth_date: string | null; mother_id: string | null;
  father_code: string | null; father_raw: string | null; origin: string | null;
  origin_number: string | null; arrival_date: string | null; group_name: string | null;
  status: n.Status; note: string | null;
}
export interface Issue { sheet: string; row_no: number; level: 'skipped' | 'check'; problem: string; raw: Cell[] }
type Row = Record<string, unknown>;

export interface Parsed {
  groups: { name: string }[];
  bulls: Row[];
  animals: Animal[];
  inseminations: Row[];
  calvings: Row[];
  milk_tests: Row[];
  treatments: Row[];
  vet_events: Row[];
  movements: Row[];
  exits: Row[];
  import_issues: Issue[];
}

const REQUIRED: Record<string, string[]> = {
  'Реестр': ['Инв. №', 'ИНЖ', 'Кличка', 'Пол', 'Порода', 'Дата рождения', 'Мать', 'Отец', 'Происхождение', 'Номер страны происхождения', 'Дата поступления', 'Группа', 'Статус', 'Примечание'],
  'Осеменения': ['Дата', 'Инв. №', 'Бык', 'Семя с заданным полом', 'Техник', 'Как выявили готовность', 'Дата УЗИ', 'Результат УЗИ'],
  'Отёлы': ['Дата отёла', 'Инв. № коровы', '№ лактации', 'Ход отёла', 'Пол телёнка', 'Вес телёнка, кг', 'Инв. № телёнка', 'Примечание'],
  'Контрольные дойки': ['Animal ID', 'Test date', 'Milk (kg)', 'Fat (%)', 'Protein (%)', 'SCC (x1000/ml)', 'DIM'],
  'Ветжурнал': ['Дата', 'Животное', 'Диагноз', 'Препарат', 'Доза', 'Способ введения', 'Курс, дн.', 'Ожидание по молоку, дн.', 'Ветврач'],
  'Ветмероприятия': ['Дата', 'ИНЖ', 'Мероприятие', 'Препарат / метод', 'Серия', 'Результат'],
  'Перемещения': ['Дата', 'Инв. №', 'Откуда', 'Куда', 'Основание'],
  'Выбытие': ['Дата', 'ИНЖ', 'Инв. №', 'Вид выбытия', 'Причина', 'Живой вес, кг', 'Акт №'],
  'Быки': ['Код', 'Кличка', 'Порода', 'Поставщик', 'Страна'],
};

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function parse(sheets: Sheets, newId: () => string = () => crypto.randomUUID()): Parsed {
  for (const [sheet, columns] of Object.entries(REQUIRED)) {
    const head = sheets[sheet]?.[0];
    if (!head) throw new Error(`В файле нет листа «${sheet}»`);
    const missing = columns.filter((c) => !head.includes(c));
    if (missing.length) throw new Error(`Лист «${sheet}»: нет колонок ${missing.join(', ')}`);
  }

  const issues: Issue[] = [];
  const groups = new Set<string>();
  const animals: Animal[] = [];
  const byInv = new Map<number, Animal[]>();
  const byInj = new Map<string, Animal>();

  /** Непустые строки листа с доступом к ячейке по названию колонки. */
  function* rows(sheet: string) {
    const [head, ...body] = sheets[sheet];
    const col = new Map(head.map((h, i) => [h, i]));
    for (const [i, raw] of body.entries()) {
      if (raw.every((c) => n.text(c) === null)) continue;
      yield {
        get: (name: string): Cell => raw[col.get(name)!] ?? null,
        skip: (problem: string) => issues.push({ sheet, row_no: i + 2, level: 'skipped', problem, raw }),
        check: (problem: string) => issues.push({ sheet, row_no: i + 2, level: 'check', problem, raw }),
      };
    }
  }
  type Line = ReturnType<typeof rows> extends Generator<infer T> ? T : never;

  const groupName = (line: Line, v: Cell): string | null => {
    const { name, known } = n.group(v);
    if (!known) line.check(`Неизвестная группа «${name}»`);
    if (name) groups.add(name);
    return name;
  };

  // Быки
  const bulls: Row[] = [];
  for (const r of rows('Быки')) {
    const code = n.text(r.get('Код'));
    if (!code) { r.skip('Нет кода быка'); continue; }
    bulls.push({ code, name: n.text(r.get('Кличка')), breed: n.breed(r.get('Порода')), supplier: n.text(r.get('Поставщик')), country: n.text(r.get('Страна')) });
  }
  /** Бык записан кодом, кличкой или тем и другим, в любом регистре. */
  const bullCode = (v: Cell): string | null => {
    const s = n.text(v);
    if (!s) return null;
    const k = n.bullKey(s);
    const found = bulls.find((b) => k.includes(n.bullKey(b.code as string)))
      ?? bulls.find((b) => b.name && k.includes(n.bullKey(b.name as string)));
    return (found?.code as string) ?? null;
  };

  const add = (a: Animal, line: Line) => {
    if (a.inj && byInj.has(a.inj)) {
      line.check(`ИНЖ ${a.inj} уже есть у другого животного — здесь оставлен пустым`);
      a.inj = null;
    }
    if (a.inj) byInj.set(a.inj, a);
    if (a.inv_no !== null) byInv.set(a.inv_no, [...(byInv.get(a.inv_no) ?? []), a]);
    animals.push(a);
  };

  /** Кому принадлежал инвентарный номер в этот день: самому младшему из уже родившихся. */
  const owner = (inv: number | null, on: string, line: Line): Animal | null => {
    const list = inv === null ? undefined : byInv.get(inv);
    if (!list) return null;
    const born = list.filter((a) => !a.birth_date || a.birth_date <= on)
      .sort((a, b) => (b.birth_date ?? '').localeCompare(a.birth_date ?? ''));
    if (born[0]) return born[0];
    if (list.length > 1) return null;
    line.check('Событие раньше даты рождения животного');
    return list[0];
  };

  // Реестр
  const mothers: { animal: Animal; ref: Cell; line: Line }[] = [];
  const gone: { animal: Animal; line: Line }[] = [];
  for (const r of rows('Реестр')) {
    const sex = n.sex(r.get('Пол'));
    if (!sex) { r.skip('Не указан пол'); continue; }
    const st = n.status(r.get('Статус'));
    if (!st) r.check('Непонятный статус — считаем, что в стаде');
    const birth = n.date(r.get('Дата рождения'));
    if (!birth) r.check('Нет даты рождения');
    const id = n.inj(r.get('ИНЖ'));
    if (!id) r.check('Нет ИНЖ');
    const father = n.text(r.get('Отец'));
    if (father && !bullCode(father)) r.check(`Отец «${father}» не найден в справочнике быков`);
    const animal: Animal = {
      id: newId(), inj: id, inv_no: n.num(r.get('Инв. №')), name: n.text(r.get('Кличка')), sex,
      breed: n.breed(r.get('Порода')), birth_date: birth, mother_id: null,
      father_code: bullCode(father), father_raw: father, origin: n.text(r.get('Происхождение')),
      origin_number: n.text(r.get('Номер страны происхождения')), arrival_date: n.date(r.get('Дата поступления')),
      group_name: groupName(r, r.get('Группа')), status: st ?? 'in_herd', note: n.text(r.get('Примечание')),
    };
    add(animal, r);
    if (animal.status !== 'in_herd') gone.push({ animal, line: r });
    if (n.text(r.get('Мать'))) mothers.push({ animal, ref: r.get('Мать'), line: r });
  }

  // Отёлы: заодно создаём телят, которых нет в реестре
  const calvings: Row[] = [];
  const created = new Set<Animal>();
  const calvingRows = [...rows('Отёлы')]
    .map((r) => ({ r, on: n.date(r.get('Дата отёла')) }))
    .sort((a, b) => (a.on ?? '').localeCompare(b.on ?? ''));
  for (const { r, on } of calvingRows) {
    if (!on) { r.skip('Не разобрана дата отёла'); continue; }
    const mother = owner(n.num(r.get('Инв. № коровы')), on, r);
    if (!mother) { r.skip('Корова с таким номером не найдена'); continue; }
    const calfSex = n.sex(r.get('Пол телёнка'));
    const calfInv = n.num(r.get('Инв. № телёнка'));
    let calf: Animal | null = null;
    if (calfInv !== null) {
      calf = byInv.get(calfInv)?.find((a) => a.birth_date && days(a.birth_date, on) <= 3) ?? null;
      if (!calf && calfSex) {
        calf = {
          id: newId(), inj: null, inv_no: calfInv, name: null, sex: calfSex, breed: null, birth_date: on,
          mother_id: mother.id, father_code: null, father_raw: null, origin: 'собственного воспроизводства',
          origin_number: null, arrival_date: null, group_name: null, status: 'in_herd', note: null,
        };
        add(calf, r);
        created.add(calf);
        r.check(`Телёнка № ${calfInv} нет в реестре — создан по записи об отёле`);
      } else if (calf) calf.mother_id ??= mother.id;
    }
    calvings.push({
      animal_id: mother.id, date: on, lactation: n.num(r.get('№ лактации')), ease: n.text(r.get('Ход отёла')),
      calf_sex: calfSex, calf_weight: n.num(r.get('Вес телёнка, кг')), calf_id: calf?.id ?? null, note: n.text(r.get('Примечание')),
    });
  }

  // Матери из реестра: указаны инвентарным номером или ИНЖ
  for (const { animal, ref, line } of mothers) {
    if (animal.mother_id) continue;
    const id = n.inj(ref);
    const mother = id ? byInj.get(id) : owner(n.num(ref), animal.birth_date ?? '9999-12-31', line);
    if (mother && mother !== animal) animal.mother_id = mother.id;
    else line.check(`Мать «${ref}» не найдена`);
  }

  // Выбытие раньше остальных: по нему телята без ИНЖ получают свой номер
  const exits: Row[] = [];
  for (const r of rows('Выбытие')) {
    const on = n.date(r.get('Дата'));
    if (!on) { r.skip('Не разобрана дата'); continue; }
    const id = n.inj(r.get('ИНЖ'));
    let animal = id ? byInj.get(id) : undefined;
    if (!animal) {
      animal = owner(n.num(r.get('Инв. №')), on, r) ?? undefined;
      if (animal && id) {
        if (!animal.inj) { animal.inj = id; byInj.set(id, animal); }
        else r.check(`ИНЖ в акте (${id}) не совпадает с реестром (${animal.inj})`);
      }
    }
    if (!animal) { r.skip('Животное не найдено ни по ИНЖ, ни по инвентарному номеру'); continue; }
    const kind = n.text(r.get('Вид выбытия')) ?? 'выбытие';
    if (created.has(animal)) animal.status = n.exitStatus(kind);
    else if (animal.status === 'in_herd') r.check('Есть акт выбытия, но в реестре животное числится в стаде');
    exits.push({ animal_id: animal.id, date: on, kind, reason: n.text(r.get('Причина')), weight_kg: n.num(r.get('Живой вес, кг')), act_no: n.text(r.get('Акт №')) });
  }

  for (const { animal, line } of gone) {
    if (!exits.some((e) => e.animal_id === animal.id)) line.check('В реестре животное выбыло, но акта выбытия нет');
  }

  /** Событие листа: дата + животное, иначе строка уходит в проблемы. */
  function events(sheet: string, dateColumn: string, find: (line: Line, on: string) => Animal | null | undefined, make: (line: Line) => Row | null) {
    const out: Row[] = [];
    for (const r of rows(sheet)) {
      const on = n.date(r.get(dateColumn));
      if (!on) { r.skip('Не разобрана дата'); continue; }
      const animal = find(r, on);
      if (!animal) { r.skip('Животное не найдено'); continue; }
      const row = make(r);
      if (row) out.push({ animal_id: animal.id, date: on, ...row });
    }
    return out;
  }
  const byColumn = (column: string) => (r: Line, on: string) => owner(n.num(r.get(column)), on, r);

  const inseminations = events('Осеменения', 'Дата', byColumn('Инв. №'), (r) => {
    const usg = n.text(r.get('Результат УЗИ'));
    return {
      bull_code: bullCode(r.get('Бык')), bull_raw: n.text(r.get('Бык')),
      sexed: n.text(r.get('Семя с заданным полом')) !== null, technician: n.text(r.get('Техник')),
      heat_method: n.text(r.get('Как выявили готовность')), usg_date: n.date(r.get('Дата УЗИ')),
      usg_result: usg === 'стельная' ? 'pregnant' : usg === 'яловая' ? 'open' : null,
    };
  });

  const milk_tests = events('Контрольные дойки', 'Test date', byColumn('Animal ID'), (r) => {
    const int = (c: string) => { const v = n.num(r.get(c)); return v === null ? null : Math.round(v); };
    return { milk_kg: n.num(r.get('Milk (kg)')), fat: n.num(r.get('Fat (%)')), protein: n.num(r.get('Protein (%)')), scc: int('SCC (x1000/ml)'), dim: int('DIM') };
  });

  // В ветжурнале пишут номер, «номер кличка» или только кличку
  const treatments = events('Ветжурнал', 'Дата', (r, on) => {
    const ref = n.text(r.get('Животное')) ?? '';
    const inv = ref.match(/^\d+/);
    if (inv) return owner(Number(inv[0]), on, r);
    const present = animals.filter((a) => a.name === ref && (!a.birth_date || a.birth_date <= on)
      && !exits.some((e) => e.animal_id === a.id && (e.date as string) < on));
    if (present.length !== 1) return null;
    r.check(`Животное записано кличкой «${ref}» — сопоставлено по кличке`);
    return present[0];
  }, (r) => {
    const raw = n.text(r.get('Диагноз'));
    if (!raw) { r.skip('Нет диагноза'); return null; }
    return {
      diagnosis: n.diagnosis(raw), diagnosis_raw: raw, drug: n.text(r.get('Препарат')), dose: n.text(r.get('Доза')),
      route: n.text(r.get('Способ введения')), course_days: n.num(r.get('Курс, дн.')) ?? 1,
      milk_wait_days: n.num(r.get('Ожидание по молоку, дн.')) ?? 0, vet: n.text(r.get('Ветврач')),
    };
  });

  const vet_events = events('Ветмероприятия', 'Дата', (r) => byInj.get(n.inj(r.get('ИНЖ')) ?? ''), (r) => {
    const kind = n.text(r.get('Мероприятие'));
    if (!kind) { r.skip('Не указано мероприятие'); return null; }
    return { kind, product: n.text(r.get('Препарат / метод')), series: n.text(r.get('Серия')), result: n.labResult(r.get('Результат')) };
  });

  const movements = events('Перемещения', 'Дата', byColumn('Инв. №'), (r) => ({
    from_group: groupName(r, r.get('Откуда')), to_group: groupName(r, r.get('Куда')), reason: n.text(r.get('Основание')),
  }));

  // Группа созданных телят — по последнему перемещению
  const last = new Map<string, Row>();
  for (const m of movements) {
    const prev = last.get(m.animal_id as string);
    if (!prev || (prev.date as string) <= (m.date as string)) last.set(m.animal_id as string, m);
  }
  for (const calf of created) {
    if (calf.status === 'in_herd') calf.group_name = (last.get(calf.id)?.to_group as string) ?? null;
  }

  return {
    groups: [...groups].map((name) => ({ name })),
    bulls, animals, inseminations, calvings, milk_tests, treatments, vet_events, movements, exits,
    import_issues: issues,
  };
}
