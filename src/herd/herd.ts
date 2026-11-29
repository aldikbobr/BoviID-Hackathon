// Сводка по стаду и разбор записей без привязки. Только расчёты, без обращений к базе.
import { date, num, text, type Cell } from '../import/normalize.ts';

export interface Cow {
  id: string; inv_no: number | null; name: string | null; inj: string | null; current_group: string | null;
  pregnant: boolean; treated: boolean; blocked_until: string | null;
  no_inj: boolean; no_birth: boolean; no_mother: boolean; no_father: boolean; group_mismatch: boolean;
}

export const NO_GROUP = 'Без группы';
export const groupOf = (c: Cow) => c.current_group ?? NO_GROUP;
export const incomplete = (c: Cow) => c.no_inj || c.no_birth || c.no_mother || c.no_father || c.group_mismatch;

/** Что можно открыть списком. */
export const FILTERS = {
  all: { title: 'Все в стаде', test: () => true },
  pregnant: { title: 'Стельные', test: (c: Cow) => c.pregnant },
  treated: { title: 'На лечении', test: (c: Cow) => c.treated },
  blocked: { title: 'Молоко под запретом', test: (c: Cow) => c.blocked_until !== null },
  incomplete: { title: 'Неполная история', test: incomplete },
  no_inj: { title: 'Нет ИНЖ', test: (c: Cow) => c.no_inj },
  no_birth: { title: 'Нет даты рождения', test: (c: Cow) => c.no_birth },
  no_mother: { title: 'Не указана мать', test: (c: Cow) => c.no_mother },
  no_father: { title: 'Не указан отец', test: (c: Cow) => c.no_father },
  group_mismatch: { title: 'Группа не сходится с реестром', test: (c: Cow) => c.group_mismatch },
} satisfies Record<string, { title: string; test: (c: Cow) => boolean }>;
export type Filter = keyof typeof FILTERS;

export const count = (cows: Cow[], filter: Filter) => cows.filter(FILTERS[filter].test).length;

export function byGroup(cows: Cow[]) {
  const groups = new Map<string, Cow[]>();
  for (const c of cows) groups.set(groupOf(c), [...(groups.get(groupOf(c)) ?? []), c]);
  return [...groups]
    .map(([name, list]) => ({
      name, heads: list.length, pregnant: count(list, 'pregnant'), treated: count(list, 'treated'),
      blocked: count(list, 'blocked'), incomplete: count(list, 'incomplete'),
    }))
    .sort((a, b) => b.heads - a.heads);
}

export interface Unmatched { date: string; animal: string; diagnosis: string; drug: string; until: string | null }

/** Сколько дней держать в списке «проверить» лечение, у которого срок ожидания не записан. */
export const UNKNOWN_DAYS = 30;

/**
 * Записи ветжурнала без коровы, у которых запрет по молоку действует на дату `on`.
 * `raw` — строка листа: дата, животное, диагноз, препарат, доза, способ, курс, ожидание, врач.
 */
export function activeUnmatched(rows: Cell[][], on: string): Unmatched[] {
  return rows.flatMap((raw): Unmatched[] => {
    const from = date(raw[0]);
    const wait = num(raw[7]);
    if (!from || from > on) return [];
    const row = { date: from, animal: text(raw[1]) ?? '—', diagnosis: text(raw[2]) ?? '—', drug: text(raw[3]) ?? '—' };
    // срок не записан — это не «чисто»: показываем, пока лечение свежее
    if (wait === null) return (Date.parse(on) - Date.parse(from)) / 86_400_000 <= UNKNOWN_DAYS ? [{ ...row, until: null }] : [];
    if (wait <= 0) return [];
    const end = new Date(Date.parse(from));
    end.setUTCDate(end.getUTCDate() + Math.max(num(raw[6]) ?? 1, 1) - 1 + wait);
    const until = end.toISOString().slice(0, 10);
    if (until < on) return [];
    return [{ ...row, until }];
  });
}
