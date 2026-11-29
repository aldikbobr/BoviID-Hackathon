// Проверка того, что вводят в формы отёла и контрольной дойки. Настоящая защита — в базе.
import { isDate } from './entry.ts';
import { ru } from './history.ts';

export interface CalvingInput { date: string; lactation: string; ease: string; sex: string; weight: string; inv: string; note: string }
export interface MilkInput { date: string; milk: string; fat: string; protein: string; scc: string }

const number = (s: string) => {
  const t = s.trim().replace(',', '.');
  return t === '' ? null : Number(t);
};
export const toNumber = number;

const within = (s: string, from: number, to: number, whole = false) => {
  const v = number(s);
  return v === null || (v >= from && v <= to && (!whole || Number.isInteger(v)));
};

function checkDate(date: string, today: string, birth: string | null): string[] {
  if (!isDate(date)) return ['Укажите дату.'];
  if (date > today) return ['Дата не может быть в будущем.'];
  if (birth && date < birth) return [`Дата раньше рождения животного (${ru(birth)}).`];
  return [];
}

export function checkCalving(i: CalvingInput, today: string, birth: string | null): string[] {
  const out = checkDate(i.date, today, birth);
  if (number(i.lactation) === null || !within(i.lactation, 1, 20, true)) out.push('Номер лактации — целое число от 1 до 20.');
  if (!within(i.weight, 5, 100)) out.push('Вес телёнка — от 5 до 100 кг.');
  if (!within(i.inv, 1, 999999, true)) out.push('Инвентарный номер телёнка — только цифры.');
  if (i.inv.trim() && !i.sex) out.push('Укажите пол телёнка.');
  return out;
}

export function checkMilk(i: MilkInput, today: string, birth: string | null): string[] {
  const out = checkDate(i.date, today, birth);
  if (number(i.milk) === null || !within(i.milk, 0, 100)) out.push('Удой за сутки — от 0 до 100 кг.');
  if (!within(i.fat, 0, 15)) out.push('Жир — от 0 до 15 %.');
  if (!within(i.protein, 0, 15)) out.push('Белок — от 0 до 15 %.');
  if (!within(i.scc, 0, 100000, true)) out.push('Соматические клетки — целое число (тыс./мл).');
  return out;
}

/** Дни лактации на дату дойки: сколько прошло с последнего отёла до неё. */
export function daysInMilk(date: string, calvingDates: string[]): number | null {
  const last = calvingDates.filter((d) => d <= date).sort().at(-1);
  return last ? Math.round((Date.parse(date) - Date.parse(last)) / 86_400_000) : null;
}
