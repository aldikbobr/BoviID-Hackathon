// Сборка паспорта из записей базы: хронология, лактации, что проверить.

export const STATUS: Record<string, string> = { in_herd: 'В стаде', sold: 'Продано', culled: 'Выбраковано', dead: 'Пало', left: 'Выбыло' };
export const SEX: Record<string, string> = { f: 'самка', m: 'самец' };

export const ru = (date: string | null | undefined) => (date ? date.slice(0, 10).split('-').reverse().join('.') : '—');

export interface Stamp { created_by: string | null; created_at: string }
export interface Animal extends Stamp {
  id: string; inj: string | null; inv_no: number | null; name: string | null; sex: 'f' | 'm'; breed: string | null;
  birth_date: string | null; mother_id: string | null; father_code: string | null; father_raw: string | null;
  origin: string | null; origin_number: string | null; arrival_date: string | null; group_name: string | null;
  current_group: string | null; status: string; note: string | null;
}
export interface Insemination extends Stamp { id: number; date: string; bull_code: string | null; bull_raw: string | null; sexed: boolean; technician: string | null; usg_date: string | null; usg_result: string | null }
export interface Calving extends Stamp { date: string; lactation: number | null; ease: string | null; calf_sex: string | null; calf_weight: number | null; calf_id: string | null; note: string | null }
export interface MilkTest { date: string; milk_kg: number | null; fat: number | null; protein: number | null; scc: number | null }
export interface Treatment extends Stamp { date: string; diagnosis: string; diagnosis_raw: string | null; drug: string | null; dose: string | null; route: string | null; course_days: number; milk_wait_days: number | null; vet: string | null; milk_blocked_until: string | null }
export interface VetEvent extends Stamp { date: string; kind: string; product: string | null; series: string | null; result: string | null }
export interface Movement extends Stamp { date: string; from_group: string | null; to_group: string | null; reason: string | null }
export interface Exit extends Stamp { date: string; kind: string; reason: string | null; weight_kg: number | null; act_no: string | null }

export interface Records {
  inseminations: Insemination[]; calvings: Calving[]; milk_tests: MilkTest[]; treatments: Treatment[];
  vet_events: VetEvent[]; movements: Movement[]; exits: Exit[];
}

export const KINDS = ['Отёл', 'Осеменение', 'Лечение', 'Вакцинации и анализы', 'Перемещение', 'Выбытие'] as const;
export type Kind = (typeof KINDS)[number];

export interface Entry { date: string; kind: Kind; text: string; stamp: Stamp; calfId?: string | null }

const join = (...parts: (string | number | null | undefined | false)[]) => parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '').join(' · ');

/** Все события животного одной лентой, новые сверху. */
export function timeline(r: Records, bullName: (code: string | null, raw: string | null) => string): Entry[] {
  const out: Entry[] = [
    ...r.inseminations.map((e): Entry => ({
      date: e.date, kind: 'Осеменение', stamp: e,
      text: join(`бык ${bullName(e.bull_code, e.bull_raw)}`, e.sexed && 'семя с заданным полом', e.technician,
        e.usg_result ? `УЗИ ${ru(e.usg_date)}: ${e.usg_result === 'pregnant' ? 'стельная' : 'яловая'}` : 'результата УЗИ нет'),
    })),
    ...r.calvings.map((e): Entry => ({
      date: e.date, kind: 'Отёл', stamp: e, calfId: e.calf_id,
      text: join(e.lactation !== null && `лактация ${e.lactation}`, e.ease, e.calf_sex && (e.calf_sex === 'f' ? 'тёлочка' : 'бычок'), e.calf_weight && `${e.calf_weight} кг`, e.note),
    })),
    ...r.treatments.map((e): Entry => ({
      date: e.date, kind: 'Лечение', stamp: e,
      text: join(e.diagnosis_raw ?? e.diagnosis, e.drug, e.dose, e.route, `курс ${e.course_days} дн.`,
        e.milk_blocked_until && `молоко не сдавать до ${ru(e.milk_blocked_until)}`,
        e.milk_wait_days === null && 'СРОК ОЖИДАНИЯ ПО МОЛОКУ НЕИЗВЕСТЕН', e.vet),
    })),
    ...r.vet_events.map((e): Entry => ({
      date: e.date, kind: 'Вакцинации и анализы', stamp: e,
      text: join(e.kind, e.product, e.series && `серия ${e.series}`, e.result && (e.result === 'pos' ? 'ПОЛОЖИТЕЛЬНО' : 'отрицательно')),
    })),
    ...r.movements.map((e): Entry => ({
      date: e.date, kind: 'Перемещение', stamp: e,
      text: join(`${e.from_group ?? '—'} → ${e.to_group ?? '—'}`, e.reason),
    })),
    ...r.exits.map((e): Entry => ({
      date: e.date, kind: 'Выбытие', stamp: e,
      text: join(e.kind, e.reason, e.weight_kg && `${e.weight_kg} кг`, e.act_no && `акт № ${e.act_no}`),
    })),
  ];
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export interface Lactation { label: string; from: string | null; tests: number; avgMilk: number | null; maxMilk: number | null; fat: number | null; protein: number | null; lastScc: number | null }

const average = (values: (number | null)[]) => {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100 : null;
};

/**
 * Контрольные дойки (milk_tests) по лактациям: дойка относится к последнему отёлу (calvings) перед ней.
 * avgMilk, fat, protein — средние по дойкам лактации (пустые значения не считаются), maxMilk — максимум,
 * lastScc — соматические клетки из последней дойки, где они записаны.
 */
export function lactations(calvings: Calving[], tests: MilkTest[]): Lactation[] {
  // двойня — две записи с одной датой, лактация одна
  const starts = [...new Map(calvings.map((c) => [c.date, c])).values()].sort((a, b) => a.date.localeCompare(b.date));
  const bucket = new Map<string, MilkTest[]>();
  for (const t of [...tests].sort((a, b) => a.date.localeCompare(b.date))) {
    const start = starts.findLast((c) => c.date <= t.date)?.date ?? '';
    bucket.set(start, [...(bucket.get(start) ?? []), t]);
  }
  const rows = [...(bucket.has('') ? [null] : []), ...starts].map((c): Lactation => {
    const list = bucket.get(c?.date ?? '') ?? [];
    const milk = list.map((t) => t.milk_kg).filter((x): x is number => x !== null);
    return {
      label: c ? (c.lactation ? `${c.lactation}` : '—') : 'отёл до начала учёта',
      from: c?.date ?? null, tests: list.length, avgMilk: average(list.map((t) => t.milk_kg)),
      maxMilk: milk.length ? Math.max(...milk) : null, fat: average(list.map((t) => t.fat)),
      protein: average(list.map((t) => t.protein)), lastScc: list.findLast((t) => t.scc !== null)?.scc ?? null,
    };
  });
  return rows.reverse();
}

/** Пропуски и противоречия в истории. `exits` = null, если роль не видит выбытие. */
export function warnings(a: Animal, exits: Exit[] | null): string[] {
  const out: string[] = [];
  if (!a.inj) out.push('Нет ИНЖ');
  if (!a.birth_date) out.push('Нет даты рождения');
  if (!a.mother_id) out.push('Мать не указана');
  if (!a.father_code) out.push(a.father_raw ? `Отец «${a.father_raw}» не найден в справочнике быков` : 'Отец не указан');
  if (a.status === 'in_herd' && a.group_name && a.current_group !== a.group_name)
    out.push(`Группа в реестре «${a.group_name}», а по последнему перемещению «${a.current_group}»`);
  if (exits) {
    if (a.status === 'in_herd' && exits.length) out.push('Есть акт выбытия, но животное числится в стаде');
    if (a.status !== 'in_herd' && !exits.length) out.push('Животное выбыло, но акта выбытия нет');
  }
  return out;
}

/** До какой даты нельзя сдавать молоко, если запрет действует в день `today`. */
export function milkBlockedUntil(treatments: Treatment[], today: string): string | null {
  const active = treatments.filter((t) => t.milk_blocked_until && t.date <= today && t.milk_blocked_until >= today).map((t) => t.milk_blocked_until!);
  return active.sort().at(-1) ?? null;
}
