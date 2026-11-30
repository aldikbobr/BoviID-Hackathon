// Проверка ввода: новое животное, правка паспорта, осеменение и ветмероприятия.
// Настоящая защита — в базе.
import { isDate } from './entry.ts';
import { ru } from './history.ts';
import { inj } from '../import/normalize.ts';

export const VET_KINDS = [
  'Вакцинация против ящура', 'Вакцинация против сибирской язвы', 'Вакцинация против ИРТ, ВД, ПГ-3',
  'Туберкулинизация', 'Исследование на бруцеллёз', 'Исследование на лейкоз',
];

export interface AnimalInput { inj: string; inv: string; name: string; sex: string; breed: string; birth: string; arrival: string; origin: string; originNumber: string; group: string; motherInv: string; father: string; note: string }

/** ИНЖ в любом из привычных видов → `KZT123456789`; пустая строка остаётся пустой, непонятное — null. */
export function cleanInj(value: string): string | null {
  const s = value.trim();
  return s === '' ? '' : inj(s);
}

const optionalDate = (value: string, today: string, name: string): string[] => {
  if (!value) return [];
  if (!isDate(value)) return [`${name}: неверная дата.`];
  return value > today ? [`${name} не может быть в будущем.`] : [];
};
const digits = (s: string) => /^\d{1,6}$/.test(s.trim());

/** `isNew` — паспорт создаётся: тогда нужны номер, пол и группа. */
export function checkAnimal(i: AnimalInput, today: string, isNew: boolean): string[] {
  const out: string[] = [];
  if (isNew && !digits(i.inv)) out.push('Укажите инвентарный номер (только цифры).');
  if (isNew && !i.sex) out.push('Укажите пол.');
  if (isNew && !i.group) out.push('Выберите группу.');
  if (cleanInj(i.inj) === null) out.push('ИНЖ — это KZT и 9 цифр.');
  if (i.motherInv.trim() && !digits(i.motherInv)) out.push('Номер матери — только цифры.');
  out.push(...optionalDate(i.birth, today, 'Дата рождения'), ...optionalDate(i.arrival, today, 'Дата поступления'));
  if (i.birth && i.arrival && i.arrival < i.birth) out.push('Поступление раньше рождения.');
  return out;
}

/** Дата события: настоящая, не из будущего, не раньше `after` (рождение или осеменение). */
export function checkEventDate(date: string, today: string, after: string | null): string[] {
  if (!isDate(date)) return ['Укажите дату.'];
  if (date > today) return ['Дата не может быть в будущем.'];
  if (after && date < after) return [`Дата раньше ${ru(after)}.`];
  return [];
}
